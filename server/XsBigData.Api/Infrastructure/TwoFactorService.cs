using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using OtpNet;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 两步验证(TOTP,RFC 6238)服务:绑定向导的会话态、自助关闭、登录二步票据的验证与 TOTP 防重放。
/// seed 经 Data Protection 以独立用途串(<see cref="TotpSeedPurpose"/>)密文落库——TOTP 校验需明文
/// 重算故必须可逆,用途串与 DVR/农联网/农机凭据域互解不开;恢复码是高熵一次性随机串、验证即比对,
/// 只存 SHA256 摘要不落明文。绑定会话与登录票据两类中间态都在 IMemoryCache:单实例部署、重启即清,
/// 与 ALTCHA 挑战/限流同一前提。登录侧的编排(票据签发时机、二步通过后的会话签发)在 AuthEndpoints,
/// 本类只提供验证原语。
/// </summary>
public class TwoFactorService(
    XsBigDataDbContext db,
    IMemoryCache cache,
    AuditService audit,
    TimeProvider clock,
    IDataProtectionProvider protectionProvider,
    ILogger<TwoFactorService> logger)
{
    /// <summary>
    /// 登录二步的验码失败上限。计数有两层:票据层(达到即作废,须重走密码登录)与<b>用户层</b>
    /// (15 分钟滚动窗,见 <see cref="UserFailureWindow"/>)——只钉票据层时,密码正确就能无限重铸
    /// 新票据(密码正确还会清零登录失败计数、永不触发锁号),爆破预算实际无界;用户层把
    /// 「±1 步容忍 × 30/min 限流」的有效猜测压到每 15 分钟 5 次。
    /// </summary>
    public const int MaxVerifyFailures = 5;

    /// <summary>TOTP 钉死的时窗容忍:±1 步(30s 步长)。服务器时钟前提与现有系统一致(NTP)。</summary>
    private static readonly VerificationWindow TotpWindow = new(1, 1);

    private static readonly TimeSpan SetupTicketTtl = TimeSpan.FromMinutes(5);

    /// <summary>登录二步票据 TTL:足够扫码后输码/取恢复码的人工节奏,短到不值得爆破。</summary>
    public static readonly TimeSpan LoginTicketTtl = TimeSpan.FromMinutes(5);

    /// <summary>防重放标记的驻留时长:覆盖命中窗口 ±1 步的合法存活期(90s)再留余量。</summary>
    private static readonly TimeSpan ReplayMarkTtl = TimeSpan.FromMinutes(2);

    /// <summary>otpauth URI 的发行方标识(认证器 app 里展示为「锡山农业:账号」)。</summary>
    private const string OtpIssuer = "锡山农业";

    /// <summary>TOTP seed 的 Data Protection 用途串:独立域,与 DVR 凭据("XsBigData:DvrCredential")
    /// 等互解不开——单用途串失守不波及其它密文面。</summary>
    public const string TotpSeedPurpose = "XsBigData.TotpSeed.v1";

    // 票据与标记的缓存键一律是 scope 前缀 + 摘要:票据本身是随机 256 位、标记值含 userId,
    // 键里不留任何可读明文(崩溃转储/诊断快照里只有定长十六进制)。重启即失效重来,
    // 与「重启即清」的既有口径同款
    private const string SetupTicketScope = "xsbigdata:2fa-setup-ticket";
    private const string LoginTicketScope = "xsbigdata:2fa-login-ticket";
    private const string ReplayScope = "xsbigdata:2fa-totp-replay";
    private const string UserFailureScope = "xsbigdata:2fa-user-failures";

    /// <summary>用户级失败计数的滚动窗:与密码通道锁号 15 分钟同档。票据可被正确密码无限重铸,
    /// 预算必须挂在「人」上而不是「票」上。</summary>
    private static readonly TimeSpan UserFailureWindow = TimeSpan.FromMinutes(15);

    /// <summary>登录二步的待验票据(不可变 record:失败计数走整体替换,杜绝原地改写被并发读撕开)。
    /// 绝对过期时刻随实例携带——失败计数替换条目时必须原样保留,否则每次输错都把票据续期。</summary>
    private sealed record PendingEntry(int UserId, DateTime ExpiresAtUtc, int Failures);

    /// <summary>用户级失败计数(滚动窗到期即归零;成功登录顺手清零)。</summary>
    private sealed record UserFailureEntry(int Count, DateTime ExpiresAtUtc);

    /// <summary>绑定会话:Base32 seed 只活在缓存里(不落库),确认成功才加密入列——
    /// 用户中途放弃绑定不会留下任何「半绑定」存量。到期时刻随实例携带:缓存条目的逐出用
    /// 真实时钟,过期判定以服务时钟为准(测试可拨钟),双轨并行——缓存 TTL 是相对值,
    /// 假钟落后真钟时条目不会被即刻蒸发的假象由这一拆分化解。</summary>
    private sealed record SetupEntry(string SecretBase32, DateTime ExpiresAtUtc);

    /// <summary>恢复码清单的 jsonb 条目(h = 规范化形态的 SHA256 十六进制摘要,u = 已消费标记)。</summary>
    public sealed record RecoveryCodeEntry(
        [property: JsonPropertyName("h")] string Hash,
        [property: JsonPropertyName("u")] bool Used);

    /// <summary>机器码:票据已死(过期/作废/账号态已变)的统一出口——前端按信封 code
    /// 回退密码步,不靠中文文案子串判分支。</summary>
    public const string TicketInvalidCode = "TwoFactorTicketInvalid";

    /// <summary>机器码:绑定会话已死(过期/不存在)——前端按信封 code 重铸一张新票
    /// (QRCode 重新生成),同样不靠文案子串判分支。</summary>
    public const string SetupSessionInvalidCode = "TwoFactorSetupSessionInvalid";

    /// <summary>绑定向导第一步:生成 seed,只进缓存绑定一次性票据,返回 otpauth URI 与
    /// 手工录入串(桌面扫码失败时的兜底)。每调一次生成一枚新 seed——旧的随缓存 TTL 自然蒸发,
    /// 认证器里多扫几枚并存无害,确认以最后一次提交的票据为准。
    /// 已启用即拒绝:重绑(覆盖 seed + 换发 10 组新恢复码)与关闭在攻击者手里等价,而关闭
    /// (<see cref="DisableAsync"/>)有密码闸——这侧不开「无凭据覆盖」的旁门,否则被劫会话
    /// 不必「关闭」、改「重绑」即可把第二因子换成自己的 seed 与刚抄走明文的恢复码。
    /// 更换认证器的正路:先关闭(验密码)再重新绑定。</summary>
    public async Task<(bool Ok, string Error, TwoFactorSetup? Setup)> BeginSetupAsync(int userId,
        CancellationToken ct = default)
    {
        var user = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.Username, u.TwoFactorSecret })
            .FirstOrDefaultAsync(ct);
        if (user is null)
            return (false, "用户不存在", null);
        if (user.TwoFactorSecret is not null)
            return (false, "已开启两步验证;如需更换认证器,请先关闭两步验证(需验证登录密码)后再重新绑定", null);

        var secretBase32 = Base32Encoding.ToString(RandomNumberGenerator.GetBytes(20));
        var ticket = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        cache.Set(CacheKey(SetupTicketScope, ticket), new SetupEntry(secretBase32, Expiry(SetupTicketTtl)),
            SetupTicketTtl);

        // algorithm/digits/period 与 Otp.NET 的 TOTP 默认参数一致,显式写进 URI 让认证器与本端同尺
        var uri = $"otpauth://totp/{Uri.EscapeDataString(OtpIssuer)}:{Uri.EscapeDataString(user.Username)}"
                  + $"?secret={secretBase32}&issuer={Uri.EscapeDataString(OtpIssuer)}"
                  + "&algorithm=SHA1&digits=6&period=30";
        return (true, "", new TwoFactorSetup(ticket, uri, secretBase32));
    }

    /// <summary>绑定向导第二步:先验当前登录密码(审查修复 2026-10-07 M-1:绑定在确认步才生效,
    /// 而绑定会话票据是登录态里随手铸得的中间态——不验密即"被劫会话无凭据换因子",攻击者可绑
    /// 自己的认证器锁死真主人;与 <see cref="DisableAsync"/> 同款闸门,开启与关闭两侧凭据要求
    /// 对齐。密码错与码错是两把独立的闸,密码失败不计入 TOTP 失败预算),再验当前窗口码,
    /// 通过即 seed 加密落库 + 生成 10 组恢复码。
    /// 恢复码明文只在本次响应出现(前端一次性展示),落库的是规范化形态的 SHA256 摘要。
    /// 票据一次性:仅在确认成功后消费,输错码可原地重试(会话仍受 5 分钟 TTL 约束)。
    /// 审查修复 2026-10-07 S-1:验码失败计入用户级失败预算(与登录二步共用同一把计数,
    /// 阈值 <see cref="MaxVerifyFailures"/> 次 + <see cref="UserFailureWindow"/> 滚动窗口同款)——
    /// 绑定确认与登录二步的验码对象是同一枚 seed,合并记账两渠道合计猜测速率才有界;
    /// 超限锁定期内直接拒绝,不再做 TOTP 计算。</summary>
    public async Task<(bool Ok, string Error, string? ErrorCode, IReadOnlyList<string>? RecoveryCodes)>
        ConfirmSetupAsync(int userId, string? setupTicket, string? code, string? password,
            CancellationToken ct = default)
    {
        var setupKey = CacheKey(SetupTicketScope, setupTicket ?? "");
        if (!cache.TryGetValue(setupKey, out SetupEntry? entry) || entry is null
            || entry.ExpiresAtUtc <= clock.GetUtcNow().UtcDateTime)
        {
            cache.Remove(setupKey);
            return (false, "绑定会话已过期或不存在,请重新开始绑定", SetupSessionInvalidCode, null);
        }

        var normalized = NormalizeCode(code);
        if (normalized.Length == 0)
            return (false, "请输入认证器当前显示的 6 位动态码", null, null);

        // 审查修复 2026-10-07 S-1:用户级预算闸,先闸后算——达限时返回前不做 TOTP 展开,
        // 也不做密码验算(Argon2id 是本路径最贵的一步,锁定期内连它都省下)
        var now = clock.GetUtcNow().UtcDateTime;
        var failureKey = CacheKey(UserFailureScope, userId.ToString());
        if (cache.TryGetValue(failureKey, out UserFailureEntry? budget) && budget is not null
            && budget.ExpiresAtUtc > now && budget.Count >= MaxVerifyFailures)
            return (false, "尝试次数过多,请稍后再试", null, null);

        // 密码闸(M-1):验密失败直述"登录密码不正确",不触碰 TOTP 失败预算——密码与动态码
        // 各记各账,混账等于拿码闸的锁定去惩罚(或豁免)密码通道。文案不复用 DisableAsync 的
        // 合并口径("密码不正确或两步验证未开启"):此处 2FA 必然未开启,合并话术反而误导。
        // 验过的用户实体直接供下方落库复用,不再二次查询。
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return (false, "用户不存在", null, null);
        if (user.PasswordHash is null || !PasswordHasher.Verify(password ?? "", user.PasswordHash))
            return (false, "登录密码不正确", null, null);

        var totp = new Totp(Base32Encoding.ToBytes(entry.SecretBase32));
        // Otp.NET 对 DateTime 不看 Kind、按原始刻度直接当 UTC 窗口——传本地挂钟(GetLocalNow)
        // 会把窗口整体偏掉时区偏移,动态码永不命中;时刻统一取服务时钟的 UTC 形态
        if (!totp.VerifyTotp(now, normalized, out _, TotpWindow))
        {
            // 失败落账:窗口随最近一次失败滑动(与 VerifyLoginAsync 同口径);成功路径在下方清零
            var failures = budget is { } b && b.ExpiresAtUtc > now ? b.Count + 1 : 1;
            cache.Set(failureKey, new UserFailureEntry(failures, now + UserFailureWindow), UserFailureWindow);
            return (false, "动态码不正确,请确认认证器时间后重试", null, null);
        }

        var recoveryCodes = Enumerable.Range(0, 10)
            .Select(_ => FormatRecoveryCode(RandomNumberGenerator.GetBytes(8)))
            .ToArray();
        var stored = JsonSerializer.Serialize(
            recoveryCodes.Select(c => new RecoveryCodeEntry(RecoveryHash(NormalizeCode(c)), false)).ToArray());

        user.TwoFactorSecret = SeedProtector().Protect(entry.SecretBase32);
        user.RecoveryCodes = stored;
        // 审计与业务写入同批提交(EF 单次 SaveChanges 即单事务)
        audit.Enqueue(user.Id, user.DisplayName, "系统登录", "开启了登录两步验证");
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // seed 尚未落库,重试只是再抢一次版本
            return (false, "该账号刚有其他操作正在保存,请稍后重试", null, null);
        }

        cache.Remove(setupKey);
        // 确认成功即证明持码,顺手清零用户级失败预算(与 VerifyLoginAsync 成功路径同口径)
        cache.Remove(failureKey);
        return (true, "", null, recoveryCodes);
    }

    /// <summary>状态查询:seed 在列即已启用——绑定即开启,无独立布尔位。</summary>
    public async Task<bool> IsEnabledAsync(int userId, CancellationToken ct = default)
    {
        return await db.Users.AsNoTracking()
            .Where(u => u.Id == userId && u.TwoFactorSecret != null)
            .AnyAsync(ct);
    }

    /// <summary>自助关闭:验当前登录密码(防会话被劫后一键拆除第二因子)。
    /// 密码错误与未启用两步验证共用同一文案——响应不区分两种状态,不构成「该账号是否开着 2FA」的探针。</summary>
    public async Task<(bool Ok, string Error)> DisableAsync(int userId, string password,
        CancellationToken ct = default)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return (false, "用户不存在");

        if (user.PasswordHash is null || !PasswordHasher.Verify(password ?? "", user.PasswordHash)
            || user.TwoFactorSecret is null)
            return (false, "密码不正确或两步验证未开启");

        user.TwoFactorSecret = null;
        user.RecoveryCodes = null;
        audit.Enqueue(user.Id, user.DisplayName, "系统登录", "关闭了登录两步验证");
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (false, "该账号刚有其他操作正在保存,请稍后重试");
        }

        return (true, "");
    }

    /// <summary>密码登录通过但账号开着两步验证:铸造一次性二步票据。此刻不签 Cookie、不写
    /// 成功审计——「过了密码关」不产生任何登录痕迹,完整登录在二步通过时成立。</summary>
    public string CreateLoginChallenge(int userId)
    {
        var ticket = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        cache.Set(CacheKey(LoginTicketScope, ticket), new PendingEntry(userId, Expiry(LoginTicketTtl), 0),
            LoginTicketTtl);
        return ticket;
    }

    /// <summary>登录二步验证:先验票据、再验码(TOTP 或恢复码二选一),成功返回用户 Id 并消费
    /// 票据,由调用方走统一签发段。失败计数分两层:票据层达上限即作废;用户层 15 分钟滚动窗
    /// 同步落账——新铸票据在窗口内同样被拒(密码正确不该是爆破预算的重置键,正确密码还会
    /// 清零锁号计数,票据层单独存在时预算实际无界)。TOTP 命中即记防重放标记,同码第二用被拒。
    /// ErrorCode 非 null = 票据已死/局面已变,前端应回退密码步。</summary>
    public async Task<(bool Ok, string Error, int? UserId, string? ErrorCode)> VerifyLoginAsync(
        string? ticket, string? code, CancellationToken ct = default)
    {
        var ticketKey = CacheKey(LoginTicketScope, ticket ?? "");
        if (!cache.TryGetValue(ticketKey, out PendingEntry? pending) || pending is null
            || pending.ExpiresAtUtc <= clock.GetUtcNow().UtcDateTime)
        {
            cache.Remove(ticketKey);
            return (false, "登录验证已过期,请重新输入密码", null, TicketInvalidCode);
        }

        var normalized = NormalizeCode(code);
        if (normalized.Length == 0)
            return (false, "请输入动态码或恢复码", null, null);

        var user = await db.Users.AsNoTracking()
            .Where(u => u.Id == pending.UserId)
            .Select(u => new { u.Id, u.DisplayName, u.TwoFactorSecret, u.RecoveryCodes })
            .FirstOrDefaultAsync(ct);
        // 绑定后被删号/被管理员重置清掉 seed 的竞态兜底:票据一并作废,不留悬空引用
        if (user?.TwoFactorSecret is null)
        {
            cache.Remove(ticketKey);
            return (false, "两步验证未开启,请重新登录", null, TicketInvalidCode);
        }

        // 用户级预算闸:窗口内失败达上限即拒(票据不动,反正在窗口内也活不到那么久);成功路径清零
        var now = clock.GetUtcNow().UtcDateTime; // Otp.NET 按原始刻度当 UTC,勿传本地挂钟
        var failureKey = CacheKey(UserFailureScope, user.Id.ToString());
        if (cache.TryGetValue(failureKey, out UserFailureEntry? budget) && budget is not null
            && budget.ExpiresAtUtc > now && budget.Count >= MaxVerifyFailures)
            return (false, "尝试次数过多,请稍后再试", null, TicketInvalidCode);

        string? secret = null;
        try
        {
            secret = SeedProtector().Unprotect(user.TwoFactorSecret);
        }
        catch (System.Security.Cryptography.CryptographicException ex)
        {
            // 密钥环缺失/损坏:验证永远不可能通过,作废票据并把出路指向管理员救援通道
            logger.LogError(ex, "两步验证 seed 解密失败(密钥环缺失或损坏,用户 {UserId})", user.Id);
        }

        if (secret is null)
        {
            cache.Remove(ticketKey);
            await audit.LogAsync(user.Id, user.DisplayName, "系统登录",
                "两步验证 seed 解密失败(密钥环缺失或损坏),登录验证作废", CancellationToken.None);
            return (false, "两步验证配置已失效,请联系管理员重置密码", null, TicketInvalidCode);
        }

        var totp = new Totp(Base32Encoding.ToBytes(secret));
        if (totp.VerifyTotp(now, normalized, out var matched, TotpWindow))
        {
            // 防重放:同码在合法存活期内只能消费一次。并发双用至多放行一支——标记先到先得,
            // 落败方重试的代价是等下一个 30s 窗口(多设备并发的接受语义)
            var replayKey = CacheKey(ReplayScope, $"{user.Id}:{matched}");
            if (cache.TryGetValue(replayKey, out _))
                return (false, "该动态码已被使用,请等待下一个窗口后重试", null, null);
            cache.Set(replayKey, true, ReplayMarkTtl);
            cache.Remove(ticketKey);
            cache.Remove(failureKey);
            return (true, "", user.Id, null);
        }

        if (await TryConsumeRecoveryCodeAsync(user.Id, user.RecoveryCodes, normalized, ct))
        {
            cache.Remove(ticketKey);
            cache.Remove(failureKey);
            await audit.LogAsync(user.Id, user.DisplayName, "系统登录", "两步验证登录成功(使用恢复码)",
                CancellationToken.None);
            return (true, "", user.Id, null);
        }

        // 两层计数同步落账:用户层窗口随最近一次失败滑动(每次失败把到期推到 now+窗口,
        // 达上限后闸门先返回、不再续期);票据层达上限即作废。每次失败留审计
        var failures = budget is { } b && b.ExpiresAtUtc > now ? b.Count + 1 : 1;
        cache.Set(failureKey, new UserFailureEntry(failures, now + UserFailureWindow), UserFailureWindow);
        if (pending.Failures + 1 >= MaxVerifyFailures)
        {
            cache.Remove(ticketKey);
            await audit.LogAsync(user.Id, user.DisplayName, "系统登录",
                $"两步验证连续失败 {MaxVerifyFailures} 次,登录验证作废", CancellationToken.None);
            return (false, "尝试次数过多,请重新输入密码", null, TicketInvalidCode);
        }

        // 失败替换保留原票据的剩余存活(到期时刻由服务时钟记账,缓存只做逐出)
        cache.Set(ticketKey, pending with { Failures = pending.Failures + 1 },
            pending.ExpiresAtUtc - now);
        await audit.LogAsync(user.Id, user.DisplayName, "系统登录", "两步验证失败(动态码或恢复码错误)",
            CancellationToken.None);
        return (false, "动态码或恢复码不正确", null, null);
    }

    /// <summary>恢复码消费:规范化后逐条比对未用摘要,命中即整列重写置 used。
    /// 并发双花不走实体并发令牌(本仓 xmin 只映射 SystemSetting,给 User 加并发令牌会波及
    /// 全部用户管理写入面)——改用 CAS 单语句:整列新 json 写入 WHERE 原串全等,
    /// 影响行数 0 = 已被并发消费/状态已变,按「码不正确」落败(码已被对方消费),
    /// 至多放行一支。</summary>
    private async Task<bool> TryConsumeRecoveryCodeAsync(int userId, string? storedJson, string normalized,
        CancellationToken ct)
    {
        if (storedJson is null)
            return false;
        RecoveryCodeEntry[] entries;
        try
        {
            entries = JsonSerializer.Deserialize<RecoveryCodeEntry[]>(storedJson) ?? [];
        }
        catch (JsonException)
        {
            return false;
        }

        var digest = RecoveryHash(normalized);
        // 审查修复 2026-10-07 S-5:摘要比对收口常量时间(两侧均应为 SHA256 十六进制定长形态)
        var hit = Array.FindIndex(entries, e => !e.Used && DigestEquals(e.Hash, digest));
        if (hit < 0)
            return false;
        entries[hit] = entries[hit] with { Used = true };
        var updated = JsonSerializer.Serialize(entries);
        // CAS 仲裁:WHERE recovery_codes = @原json。jsonb 的等值比较是语义级(规范化后比对),
        // 写入侧与读取侧同用一套序列化形状,正常态下原串恒可复现
        var affected = await db.Users
            .Where(u => u.Id == userId && u.RecoveryCodes == storedJson)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.RecoveryCodes, updated), ct);
        return affected > 0;
    }

    /// <summary>管理员重置密码连带关闭两步验证(幂等:没开即无操作)。
    /// 返回是否实际清除了配置,供审计文案区分「纯重置」与「重置并关闭两步验证」。
    /// 只改实体列不落库——随重置密码的既有 SaveChanges 同批提交。</summary>
    public static bool ClearForReset(User user)
    {
        if (user.TwoFactorSecret is null && user.RecoveryCodes is null)
            return false;
        user.TwoFactorSecret = null;
        user.RecoveryCodes = null;
        return true;
    }

    /// <summary>恢复码摘要:规范化形态的 SHA256 十六进制(大写)。高熵随机串只存摘要不落明文,
    /// 摘要不可逆推——离线枚举的代价高于在线面(票据 TTL × 失败上限)本身就是设计前提。</summary>
    private static string RecoveryHash(string normalized)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(normalized)));

    /// <summary>定长摘要等值比较(审查修复 2026-10-07 S-5):先比长度(长度非机密,正常形态两侧
    /// 恒为 SHA256 十六进制的 64 字符),再走 <see cref="CryptographicOperations.FixedTimeEquals"/>
    /// 消除理论时序旁路;null 语义与字符串相等一致(双 null 为等)。入库摘要由本类生成,此处
    /// 的 null/变长分支只为防御 jsonb 被手改的畸形形态。</summary>
    private static bool DigestEquals(string? left, string? right)
    {
        if (left is null || right is null)
            return left is null && right is null;
        return left.Length == right.Length
            && CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(left), Encoding.UTF8.GetBytes(right));
    }

    /// <summary>seed 的解密器(独立用途串,与 DVR/农联网/农机凭据域互解不开)。</summary>
    private IDataProtector SeedProtector() =>
        seedProtector ??= protectionProvider.CreateProtector(TotpSeedPurpose);
    private IDataProtector? seedProtector;

    /// <summary>票据到期时刻(服务时钟记账)。</summary>
    private DateTime Expiry(TimeSpan ttl) => clock.GetUtcNow().UtcDateTime + ttl;

    /// <summary>缓存键:scope 前缀 + 原文 SHA256 十六进制——转储/快照里只有定长摘要,不留明文。</summary>
    private static string CacheKey(string scope, string raw)
        => $"{scope}:{Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw)))}";

    /// <summary>输码规范化:去首尾空白、连字符与空格后转大写——TOTP 是纯数字不受影响,
    /// 恢复码 XXXX-XXXX-XXXX-XXXX 连字符随意、大小写皆容。</summary>
    private static string NormalizeCode(string? code)
        => new string((code ?? "").Where(c => c is not ('-' or ' ')).ToArray()).Trim().ToUpperInvariant();

    /// <summary>恢复码明文形态:8 字节随机 → 16 位大写十六进制 → 4 字符一组连字符相连(64 bit 熵)。</summary>
    private static string FormatRecoveryCode(byte[] bytes)
    {
        var hex = Convert.ToHexString(bytes);
        return $"{hex[..4]}-{hex[4..8]}-{hex[8..12]}-{hex[12..16]}";
    }
}

/// <summary>绑定向导第一步回执:otpauthUri 供扫码,secretBase32 供手工录入兜底。</summary>
public sealed record TwoFactorSetup(string SetupTicket, string OtpauthUri, string SecretBase32);
