using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using OtpNet;
using Xunit;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 两步验证服务:绑定会话的 TTL 与一次性、确认步的登录密码闸(M-1:密码错拒绝不落库、
/// 不烧码闸预算;码错照旧落账)、确认码错误不落库、seed 密文落库可解(用途串隔离)、
/// 恢复码生成形态/一次性消费/CAS 并发双花仲裁、登录二步票据的验证分派(TOTP/恢复码)、
/// 时窗容忍、TOTP 防重放、两层失败预算(票据 5 次作废 + 用户级窗口达限新票据同拒)、
/// UTC 窗口判定(非零时区假钟 + 独立 RFC 6238 直算比对)、自助关闭与重置清除。
/// 时间统一走假钟拨动(服务以注入 TimeProvider 记账,缓存只做真实时钟逐出——双轨拆分可测)。
/// 跑在共享 ServerFixture 的 PG 容器上(jsonb 列与 ExecuteUpdate CAS 语义须真库)。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class TwoFactorServiceTests : IDisposable
{
    // 口令样本统一引用 ServerFixture(15 位四类合规,直插库不经策略校验,但仍守同一样本口径)
    private const string Password = ServerFixture.AdminPassword;

    private readonly ServerFixture fixture;
    private readonly EphemeralDataProtectionProvider _dp = new();
    private readonly FakeClock _clock = new(
        new DateTimeOffset(2026, 10, 6, 8, 0, 0, TimeSpan.Zero), LocalZoneBeijing());
    private readonly MemoryCache _cache = new(new MemoryCacheOptions());
    private readonly XsBigDataDbContext _db;
    private readonly TwoFactorService _svc;
    private readonly int _userId;

    public TwoFactorServiceTests(ServerFixture fixture)
    {
        this.fixture = fixture;
        _db = NewDbContext(fixture.ConnectionString);
        // 每用例随机用户名:users.username 唯一索引,共享库上互不干扰
        var user = new User
        {
            Username = $"tf-{Guid.NewGuid():N}"[..16],
            PasswordHash = PasswordHasher.Hash(Password),
            DisplayName = "两步验证测试用户",
        };
        _db.Users.Add(user);
        _db.SaveChanges();
        _userId = user.Id;

        _svc = new TwoFactorService(_db, _cache,
            new AuditService(_db, httpAccessor: null), _clock, _dp,
            NullLogger<TwoFactorService>.Instance);
    }

    public void Dispose() => _db.Dispose();

    private static XsBigDataDbContext NewDbContext(string connectionString) => new(
        new DbContextOptionsBuilder<XsBigDataDbContext>()
            .UseNpgsql(connectionString)
            .UseSnakeCaseNamingConvention()
            .Options);

    /// <summary>本机时区钉成北京(UTC+8):UTC 窗口判定用例要求假钟带非零时区偏移</summary>
    private static TimeZoneInfo LocalZoneBeijing() =>
        TimeZoneInfo.FindSystemTimeZoneById(OperatingSystem.IsWindows() ? "China Standard Time" : "Asia/Shanghai");

    /// <summary>可拨假钟:服务内一切到期判定/窗口计算都以它为准(缓存逐出走真实时钟,双轨并行)。</summary>
    private sealed class FakeClock(DateTimeOffset start, TimeZoneInfo zone) : TimeProvider
    {
        private DateTimeOffset now = start;

        public override DateTimeOffset GetUtcNow() => now;

        public override TimeZoneInfo LocalTimeZone => zone;

        public void Advance(TimeSpan time) => now += time;
    }

    /// <summary>走完整绑定向导开启两步验证(密码闸 + 票据有效 + 当前窗口码正确),返回一次性恢复码明文</summary>
    private async Task<IReadOnlyList<string>> EnableAsync(TwoFactorService? svc = null)
    {
        svc ??= _svc;
        var (setupOk, setupErr, setup) = await svc.BeginSetupAsync(_userId);
        Assert.True(setupOk, setupErr);
        var (ok, error, _, codes) = await svc.ConfirmSetupAsync(_userId, setup!.SetupTicket,
            ComputeTotp(setup.SecretBase32, _clock.GetUtcNow().UtcDateTime), Password);
        Assert.True(ok, $"绑定向导失败:{error}");
        return codes!;
    }

    private string UnprotectSeed(string cipher) =>
        _dp.CreateProtector(TwoFactorService.TotpSeedPurpose).Unprotect(cipher);

    private async Task<User> ReloadUserAsync()
    {
        await using var db = NewDbContext(fixture.ConnectionString);
        return await db.Users.AsNoTracking().SingleAsync(u => u.Id == _userId);
    }

    private static string ComputeTotp(string secretBase32, DateTime timestamp)
        => new Totp(Base32Encoding.ToBytes(secretBase32)).ComputeTotp(timestamp);

    /// <summary>造一个"几乎不可能命中假钟时间轴窗口"的 6 位错码</summary>
    private static string WrongCode(string secretBase32, DateTime at)
    {
        var real = ComputeTotp(secretBase32, at);
        return real == "000000" ? "000001" : "000000";
    }

    // ------------------------------------------------------------------ 绑定向导

    [Fact]
    public async Task Confirm_Setup_Ticket_Expired_Or_Unknown_Persists_Nothing()
    {
        var (setupOk, setupErr, setup) = await _svc.BeginSetupAsync(_userId);
        Assert.True(setupOk, setupErr);
        _clock.Advance(TimeSpan.FromMinutes(6)); // 超过 5 分钟会话 TTL

        var (okExpired, errExpired, expiredCode, codesExpired) =
            await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket, "123456", Password);
        Assert.False(okExpired);
        Assert.Null(codesExpired);
        Assert.Contains("过期", errExpired);
        // 会话已死挂机器码:前端按 code 换新票重扫,不靠中文文案子串判分支
        Assert.Equal(TwoFactorService.SetupSessionInvalidCode, expiredCode);

        var (okGhost, _, _, _) = await _svc.ConfirmSetupAsync(_userId, "FFFF", "123456", Password);
        Assert.False(okGhost);
        Assert.Null((await ReloadUserAsync()).TwoFactorSecret);
    }

    [Fact]
    public async Task Confirm_Wrong_Code_Keeps_Session_For_Retry_And_Persists_Nothing()
    {
        var (setupOk, setupErr, setup) = await _svc.BeginSetupAsync(_userId);
        Assert.True(setupOk, setupErr);

        var (ok, error, _, codes) = await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket,
            WrongCode(setup.SecretBase32, _clock.GetUtcNow().UtcDateTime), Password);

        Assert.False(ok);
        Assert.Null(codes);
        Assert.Null((await ReloadUserAsync()).TwoFactorSecret);
        // 输错码不清会话:同一票据换正确的码原地重试(仍在 TTL 内)
        var (okRetry, errorRetry, _, codesRetry) = await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket,
            ComputeTotp(setup.SecretBase32, _clock.GetUtcNow().UtcDateTime), Password);
        Assert.True(okRetry, errorRetry);
        Assert.NotNull(codesRetry);
    }

    [Fact]
    public async Task Confirm_Wrong_Password_Is_Refused_And_Persists_Nothing()
    {
        // 审查修复 M-1:确认是绑定生效步,须复验当前登录密码(与 DisableAsync 同款闸)——
        // 密码错 + 码对:按"登录密码不正确"拒绝,seed 不落库;票据不被密码错消费,
        // 纠正密码后同一票据可原票确认成功(与"输错码可原地重试"同款会话语义)
        var (setupOk, setupErr, setup) = await _svc.BeginSetupAsync(_userId);
        Assert.True(setupOk, setupErr);
        var code = ComputeTotp(setup!.SecretBase32, _clock.GetUtcNow().UtcDateTime);

        var (ok, error, _, codes) = await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket, code, "Wrong!Pass99");
        Assert.False(ok);
        Assert.Equal("登录密码不正确", error);
        Assert.Null(codes);
        Assert.Null((await ReloadUserAsync()).TwoFactorSecret);

        var (okRetry, errorRetry, _, codesRetry) =
            await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket, code, Password);
        Assert.True(okRetry, errorRetry);
        Assert.NotNull(codesRetry);
    }

    [Fact]
    public async Task Confirm_Password_Failures_Do_Not_Burn_The_Totp_Budget()
    {
        // 密码与动态码是两把独立的闸:密码连错达码闸上限的次数也不落 TOTP 失败预算,
        // 随后正确密码 + 正确码照常绑定成功(若混账记账,这里会撞"尝试次数过多")
        var (setupOk, setupErr, setup) = await _svc.BeginSetupAsync(_userId);
        Assert.True(setupOk, setupErr);
        var code = ComputeTotp(setup!.SecretBase32, _clock.GetUtcNow().UtcDateTime);
        for (var i = 0; i < TwoFactorService.MaxVerifyFailures; i++)
        {
            var (ok, error, _, _) = await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket, code, "Wrong!Pass99");
            Assert.False(ok);
            Assert.Equal("登录密码不正确", error);
        }

        var (okFinal, errorFinal, _, codesFinal) =
            await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket, code, Password);
        Assert.True(okFinal, errorFinal);
        Assert.NotNull(codesFinal);
    }

    [Fact]
    public async Task Confirm_Right_Password_Wrong_Code_Still_Burns_The_Totp_Budget()
    {
        // 码错(密码对)照旧落账:达上限后预算闸先返回,连正确密码 + 正确码也拒,seed 不落库
        var (setupOk, setupErr, setup) = await _svc.BeginSetupAsync(_userId);
        Assert.True(setupOk, setupErr);
        for (var i = 0; i < TwoFactorService.MaxVerifyFailures; i++)
        {
            var (ok, error, _, _) = await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket,
                WrongCode(setup!.SecretBase32, _clock.GetUtcNow().UtcDateTime), Password);
            Assert.False(ok);
            Assert.Equal("动态码不正确,请确认认证器时间后重试", error);
        }

        var (okGated, errorGated, _, _) = await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket,
            ComputeTotp(setup!.SecretBase32, _clock.GetUtcNow().UtcDateTime), Password);
        Assert.False(okGated);
        Assert.Equal("尝试次数过多,请稍后再试", errorGated);
        Assert.Null((await ReloadUserAsync()).TwoFactorSecret);
    }

    [Fact]
    public async Task Confirm_Success_Persists_Decryptable_Seed_And_Ten_Unused_Recovery_Codes()
    {
        var (setupOk, setupErr, setup) = await _svc.BeginSetupAsync(_userId);
        Assert.True(setupOk, setupErr);
        var (ok, error, _, codes) = await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket,
            ComputeTotp(setup.SecretBase32, _clock.GetUtcNow().UtcDateTime), Password);

        Assert.True(ok, error);
        Assert.Equal(10, codes!.Count);
        foreach (var code in codes)
        {
            Assert.Matches(new Regex(@"^[0-9A-F]{4}(-[0-9A-F]{4}){3}$"), code); // XXXX-XXXX-XXXX-XXXX
        }

        var user = await ReloadUserAsync();
        // seed 密文可解且与向导发出的 Base32 一致(明文从不落库),且独立用途串(DVR 凭据域)解不开
        Assert.Equal(setup.SecretBase32, UnprotectSeed(user.TwoFactorSecret!));
        var dvrProtector = _dp.CreateProtector("XsBigData:DvrCredential");
        Assert.ThrowsAny<CryptographicException>(() => dvrProtector.Unprotect(user.TwoFactorSecret!));
        // 恢复码落库是摘要清单:10 条全部未用
        var entries = JsonSerializer.Deserialize<TwoFactorService.RecoveryCodeEntry[]>(user.RecoveryCodes!)!;
        Assert.Equal(10, entries.Length);
        Assert.All(entries, e => Assert.False(e.Used));
        Assert.All(entries, e => Assert.Equal(64, e.Hash.Length)); // SHA256 十六进制
    }

    [Fact]
    public async Task Confirm_Success_Consumes_Setup_Ticket()
    {
        var (setupOk, setupErr, setup) = await _svc.BeginSetupAsync(_userId);
        Assert.True(setupOk, setupErr);
        var (ok, _, _, _) = await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket,
            ComputeTotp(setup.SecretBase32, _clock.GetUtcNow().UtcDateTime), Password);
        Assert.True(ok);

        var (okSecond, errorSecond, _, _) = await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket, "123456", Password);
        Assert.False(okSecond);
        Assert.Contains("过期或不存在", errorSecond);
    }

    [Fact]
    public async Task BeginSetup_Is_Refused_While_Enabled_Rebind_Must_Go_Through_Disable()
    {
        // 重绑(覆盖 seed + 换发新恢复码)与关闭在攻击者手里等价:关闭侧有密码闸,
        // setup 侧不开无凭据覆盖的旁门——被劫会话"改绑"即可换掉第二因子的路走不通
        await EnableAsync();

        var (ok, error, setup) = await _svc.BeginSetupAsync(_userId);

        Assert.False(ok);
        Assert.Null(setup);
        Assert.Contains("先关闭", error);
        // 库内配置未被触碰
        Assert.NotNull((await ReloadUserAsync()).TwoFactorSecret);
    }

    // ------------------------------------------------------------------ 登录二步票据

    [Fact]
    public async Task Verify_Unknown_Or_Expired_Ticket_Is_Rejected()
    {
        var (okGhost, errGhost, userId, errorCode) = await _svc.VerifyLoginAsync("FFFF", "123456");
        Assert.False(okGhost);
        Assert.Null(userId);
        Assert.Contains("过期", errGhost);
        Assert.Equal(TwoFactorService.TicketInvalidCode, errorCode);

        await EnableAsync();
        var ticket = _svc.CreateLoginChallenge(_userId);
        _clock.Advance(TimeSpan.FromMinutes(6)); // 超过 5 分钟票据 TTL
        var secret = UnprotectSeed((await ReloadUserAsync()).TwoFactorSecret!);
        var (okExpired, errExpired, _, _) = await _svc.VerifyLoginAsync(ticket,
            ComputeTotp(secret, _clock.GetUtcNow().UtcDateTime));
        Assert.False(okExpired);
        Assert.Contains("过期", errExpired);
    }

    [Fact]
    public async Task Verify_Totp_Code_Accepts_Previous_Window_And_Rejects_Replay()
    {
        await EnableAsync();
        var secret = UnprotectSeed((await ReloadUserAsync()).TwoFactorSecret!);

        var now = _clock.GetUtcNow().UtcDateTime;
        // 上一窗口的码仍在 ±1 步容忍内
        var previous = ComputeTotp(secret, now.AddSeconds(-30));
        var ticket = _svc.CreateLoginChallenge(_userId);
        var (ok, err, userId, _) = await _svc.VerifyLoginAsync(ticket, previous);
        Assert.True(ok, err);
        Assert.Equal(_userId, userId);

        // 同码第二用:防重放拒绝,代价是等下一个窗口
        var ticket2 = _svc.CreateLoginChallenge(_userId);
        var (okReplay, errReplay, _, _) = await _svc.VerifyLoginAsync(ticket2, previous);
        Assert.False(okReplay);
        Assert.Contains("已被使用", errReplay);

        // 下一窗口的新码照常通过
        _clock.Advance(TimeSpan.FromSeconds(30));
        var next = ComputeTotp(secret, _clock.GetUtcNow().UtcDateTime);
        var (okNext, errNext, _, _) = await _svc.VerifyLoginAsync(_svc.CreateLoginChallenge(_userId), next);
        Assert.True(okNext, errNext);
    }

    [Fact]
    public async Task Verify_Recovery_Code_Works_Once_Then_Is_Burned()
    {
        var codes = await EnableAsync();

        // 大小写与连字符随意(规范化后比对)
        var (ok, err, userId, _) = await _svc.VerifyLoginAsync(
            _svc.CreateLoginChallenge(_userId), codes[0].ToLowerInvariant().Replace("-", ""));
        Assert.True(ok, err);
        Assert.Equal(_userId, userId);

        // 同码第二用即拒:恢复码一次性
        var (okSecond, errSecond, _, _) = await _svc.VerifyLoginAsync(
            _svc.CreateLoginChallenge(_userId), codes[0]);
        Assert.False(okSecond);
        Assert.Equal("动态码或恢复码不正确", errSecond);

        // 第二组恢复码不受牵连
        var (okThird, errThird, _, _) = await _svc.VerifyLoginAsync(
            _svc.CreateLoginChallenge(_userId), codes[1]);
        Assert.True(okThird, errThird);

        // 库内清单:前两条已置 used
        var entries = JsonSerializer.Deserialize<TwoFactorService.RecoveryCodeEntry[]>(
            (await ReloadUserAsync()).RecoveryCodes!)!;
        Assert.Equal(2, entries.Count(e => e.Used));
    }

    [Fact]
    public async Task Recovery_Cas_Update_Arbitrates_Concurrent_Double_Spend()
    {
        // 并发双花的仲裁语义:两个"请求"各自持同一旧值快照先后做 CAS 重写(服务内
        // TryConsumeRecoveryCodeAsync 的语句形态),WHERE 原值全等让后提交者影响行数 0——
        // 至多放行一支,落败方按"码不正确"落败。jsonb 等值比较与 ExecuteUpdate 语义须真 PG
        var codes = await EnableAsync();
        var originalJson = (await ReloadUserAsync()).RecoveryCodes!;
        Assert.Contains("false", originalJson);

        // 两支都在消费同一枚码(codes[0]):各自持旧值快照写"该码已消费"的新清单,只有先到的一支命中
        var digest = Convert.ToHexString(SHA256.HashData(
            Encoding.UTF8.GetBytes(codes[0].Replace("-", "").ToUpperInvariant())));
        var burned = JsonSerializer.Serialize(
            JsonSerializer.Deserialize<TwoFactorService.RecoveryCodeEntry[]>(originalJson)!
                .Select(e => e.Hash == digest ? e with { Used = true } : e));
        await using var db2 = NewDbContext(fixture.ConnectionString);
        var affected1 = await _db.Users
            .Where(u => u.Id == _userId && u.RecoveryCodes == originalJson)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.RecoveryCodes, burned));
        var affected2 = await db2.Users
            .Where(u => u.Id == _userId && u.RecoveryCodes == originalJson)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.RecoveryCodes, burned));

        Assert.Equal(1, affected1);
        Assert.Equal(0, affected2); // 后提交者 CAS 落败 = 已被并发消费,按"码不正确"落败

        // 落败支的码(已被对方消费)经服务路径同样不可用,另一支不受牵连
        var (okBurned, _, _, _) = await _svc.VerifyLoginAsync(
            _svc.CreateLoginChallenge(_userId), codes[0]);
        Assert.False(okBurned);
        var (okOther, errOther, _, _) = await _svc.VerifyLoginAsync(
            _svc.CreateLoginChallenge(_userId), codes[1]);
        Assert.True(okOther, errOther);
    }

    [Fact]
    public async Task Verify_Five_Failures_Void_The_Ticket()
    {
        await EnableAsync();
        var secret = UnprotectSeed((await ReloadUserAsync()).TwoFactorSecret!);
        var ticket = _svc.CreateLoginChallenge(_userId);

        for (var i = 0; i < TwoFactorService.MaxVerifyFailures - 1; i++)
        {
            var (ok, error, _, _) = await _svc.VerifyLoginAsync(ticket,
                WrongCode(secret, _clock.GetUtcNow().UtcDateTime));
            Assert.False(ok);
            Assert.Equal("动态码或恢复码不正确", error);
        }

        // 第 5 次:票据作废
        var (ok5th, error5th, _, _) = await _svc.VerifyLoginAsync(ticket,
            WrongCode(secret, _clock.GetUtcNow().UtcDateTime));
        Assert.False(ok5th);
        Assert.Equal("尝试次数过多,请重新输入密码", error5th);

        // 票据已死:正确的码也不再放行,须重走密码登录
        var (okAfter, errorAfter, _, _) = await _svc.VerifyLoginAsync(ticket,
            ComputeTotp(secret, _clock.GetUtcNow().UtcDateTime));
        Assert.False(okAfter);
        Assert.Contains("过期", errorAfter);
    }

    [Fact]
    public async Task Verify_Failure_Budget_Persists_Across_Fresh_Tickets()
    {
        // 票据可被正确密码无限重铸(且正确密码清零锁号计数)——爆破预算必须挂在用户层:
        // 5 次失败后,窗口内新铸的票据同样被拒,机器码指回密码步
        await EnableAsync();
        var secret = UnprotectSeed((await ReloadUserAsync()).TwoFactorSecret!);
        var ticket = _svc.CreateLoginChallenge(_userId);
        for (var i = 0; i < TwoFactorService.MaxVerifyFailures; i++)
        {
            _ = await _svc.VerifyLoginAsync(ticket, WrongCode(secret, _clock.GetUtcNow().UtcDateTime));
        }

        var fresh = _svc.CreateLoginChallenge(_userId);
        var (ok, error, _, errorCode) = await _svc.VerifyLoginAsync(fresh,
            ComputeTotp(secret, _clock.GetUtcNow().UtcDateTime));

        Assert.False(ok);
        Assert.Contains("尝试次数过多", error);
        Assert.Equal(TwoFactorService.TicketInvalidCode, errorCode);
    }

    [Fact]
    public async Task Verify_Empty_Code_Does_Not_Count_As_A_Failure()
    {
        var codes = await EnableAsync();
        var ticket = _svc.CreateLoginChallenge(_userId);

        // 空码是"没输"而不是"输错":不烧失败次数,票据也不作废
        for (var i = 0; i < TwoFactorService.MaxVerifyFailures; i++)
        {
            var (ok, error, _, _) = await _svc.VerifyLoginAsync(ticket, "  --  ");
            Assert.False(ok);
            Assert.Equal("请输入动态码或恢复码", error);
        }

        // 达到失败上限的空输入后,正确的恢复码照常走完登录
        var (okAfter, errAfter, _, _) = await _svc.VerifyLoginAsync(ticket, codes[0]);
        Assert.True(okAfter, errAfter);
    }

    /// <summary>独立于 Otp.NET 的 RFC 6238 直算(UTC epoch):钉"服务端窗口取 UTC 时刻"的契约。
    /// Otp.NET 不看 DateTime.Kind、按原始刻度当 UTC——服务若传本地挂钟,非零时区下窗口整体偏掉
    /// 一个时区偏移,动态码永不命中。</summary>
#pragma warning disable CA5350 // RFC 6238 TOTP 的原语就是 HMAC-SHA1,测试替身按算法照抄
    private static string Rfc6238Code(byte[] secret, DateTimeOffset at)
    {
        var step = at.ToUnixTimeSeconds() / 30;
        var counter = new byte[8];
        var be = BitConverter.GetBytes(IPAddress.HostToNetworkOrder(step));
        Buffer.BlockCopy(be, 0, counter, 0, 8);
        var hmac = HMACSHA1.HashData(secret, counter);
        var offset = hmac[^1] & 0x0f;
        var bin = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
        return (bin % 1_000_000).ToString("D6");
    }
#pragma warning restore CA5350

    [Fact]
    public async Task Confirm_Judges_The_Window_By_Utc_Even_When_The_Clock_Has_A_Nonzero_Offset()
    {
        // 北京时区形态的假钟(UTC+8 挂钟 16:00 = UTC 08:00):替身认证器按 UTC epoch 直算,
        // 服务的确认窗口必须落在同一时刻上
        var expected = _clock.GetUtcNow();
        var (setupOk, setupErr, setup) = await _svc.BeginSetupAsync(_userId);
        Assert.True(setupOk, setupErr);

        var expectedCode = Rfc6238Code(Base32Encoding.ToBytes(setup!.SecretBase32), expected);
        var (ok, error, _, codes) =
            await _svc.ConfirmSetupAsync(_userId, setup!.SetupTicket, expectedCode, Password);

        Assert.True(ok, error);
        Assert.NotNull(codes);
    }

    // ------------------------------------------------------------------ 自助关闭与重置清除

    [Fact]
    public async Task Disable_Wrong_Password_And_Not_Enabled_Share_One_Message()
    {
        // 未启用 + 密码正确 / 密码错误:同一文案——响应不构成"该账号是否开着 2FA"的探针
        Assert.Equal("密码不正确或两步验证未开启", (await _svc.DisableAsync(_userId, Password)).Error);
        Assert.Equal("密码不正确或两步验证未开启", (await _svc.DisableAsync(_userId, "Wrong!Pass99")).Error);

        await EnableAsync();
        Assert.Equal("密码不正确或两步验证未开启", (await _svc.DisableAsync(_userId, "Wrong!Pass99")).Error);

        // 密码正确:关闭成功且两列清空
        var (ok, error) = await _svc.DisableAsync(_userId, Password);
        Assert.True(ok, error);
        var user = await ReloadUserAsync();
        Assert.Null(user.TwoFactorSecret);
        Assert.Null(user.RecoveryCodes);
    }

    [Fact]
    public void ClearForReset_Is_Idempotent_And_Reports_Whether_Anything_Was_Cleared()
    {
        // 实体的 required 字段与清除逻辑无关,占位赋值只为满足对象创建约束
        var withTwoFactor = new User
        {
            Username = "tf-clear-a",
            PasswordHash = "placeholder",
            DisplayName = "占位",
            TwoFactorSecret = "enc",
            RecoveryCodes = "[]",
        };
        Assert.True(TwoFactorService.ClearForReset(withTwoFactor));
        Assert.Null(withTwoFactor.TwoFactorSecret);
        Assert.Null(withTwoFactor.RecoveryCodes);
        Assert.False(TwoFactorService.ClearForReset(withTwoFactor)); // 再清一次:无操作

        var plain = new User { Username = "tf-clear-b", PasswordHash = "placeholder", DisplayName = "占位" };
        Assert.False(TwoFactorService.ClearForReset(plain));
    }

    [Fact]
    public async Task Verify_After_Reset_Clears_Seed_Reports_Not_Enabled()
    {
        await EnableAsync();
        // 模拟管理员重置密码后的状态:seed 已清,二步票据仍在(CreateLoginChallenge 铸于清除之前)
        await _db.Users.Where(u => u.Id == _userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.TwoFactorSecret, (string?)null)
                                      .SetProperty(u => u.RecoveryCodes, (string?)null));

        var (ok, error, _, _) = await _svc.VerifyLoginAsync(_svc.CreateLoginChallenge(_userId), "123456");

        Assert.False(ok);
        Assert.Equal("两步验证未开启,请重新登录", error);
    }
}
