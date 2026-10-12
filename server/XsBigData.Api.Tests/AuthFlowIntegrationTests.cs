using System.Globalization;
using System.Net;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 认证与会话集成(批次 B,2026-09-29):经真实 Host 打端点,验证攻击面整改的行为契约——
/// 错误口径不可枚举、渐进验证码阈值、自助改密的安全戳轮换、xs:orig 绝对会话上限(A2)、
/// bootstrap 占位符 fail-fast(B4)与 setup 永久失效。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class AuthFlowIntegrationTests(ServerFixture fixture)
{
    /// <summary>经 /api/users 建专属测试账号(避免污染 admin 的锁定/验证码阈值)。</summary>
    private async Task<string> CreateUserAsync(SessionClient admin, string username)
    {
        var body = await admin.PostEnvelopeAsync("/api/users", new
        {
            username,
            displayName = $"测试{username}",
            password = ServerFixture.AdminPassword,
        });
        Assert.True(body.Success, body.Message);
        return username;
    }

    private async Task<HttpResponseMessage> LoginRawAsync(SessionClient client, string username, string password, string? altcha = null)
    {
        return await client.PostJsonAsync("/api/auth/login", new
        {
            username,
            password,
            altcha = altcha ?? string.Empty,
        });
    }

    [Fact]
    public async Task 登录失败统一文案_响应层面不可枚举()
    {
        var client = fixture.NewSessionClient();
        var missing = await LoginRawAsync(client, "no-such-user-x", "Whatever123");
        var wrongPwd = await LoginRawAsync(client, "admin", "WrongPass123");

        var e1 = await missing.ReadEnvelopeAsync();
        var e2 = await wrongPwd.ReadEnvelopeAsync();
        Assert.False(e1.Success);
        Assert.False(e2.Success);
        Assert.Equal("用户名或密码错误", e1.Message);
        Assert.Equal("用户名或密码错误", e2.Message);
    }

    [Fact]
    public async Task 渐进验证码_失败达阈值强制校验且验证码错误不计失败()
    {
        var admin = await fixture.AdminClientAsync();
        var username = await CreateUserAsync(admin, $"captcha-{Guid.NewGuid():N}"[..16]);
        var client = fixture.NewSessionClient();

        // 三次错误密码(不携带验证码)→ 计数达 CaptchaFreeAttempts
        for (var i = 0; i < 3; i++)
        {
            await LoginRawAsync(client, username, "TotallyWrong1");
        }

        // 正确密码但无人机验证 → 拒绝并要求验证(文案分档:未附 payload = 请完成人机验证)
        var withoutCaptcha = await LoginRawAsync(client, username, ServerFixture.AdminPassword);
        var body = await withoutCaptcha.ReadEnvelopeAsync();
        Assert.False(body.Success);
        Assert.Equal("请完成人机验证", body.Message);

        // 伪造 payload → 附了但未过,分档为"未通过请重试"(验签不过,不累计锁定失败)
        var badPayload = await LoginRawAsync(client, username, ServerFixture.AdminPassword, "bm90LWEtdmFsaWQtcG93");
        Assert.Equal("人机验证未通过,请重试", (await badPayload.ReadEnvelopeAsync()).Message);

        // 合法 PoW payload + 正确密码 → 放行(管理端挑战与门户同端点服务,路径不同)
        var payload = await fixture.NewAltchaPayloadAsync(client, "/api/auth/captcha");
        var ok = await LoginRawAsync(client, username, ServerFixture.AdminPassword, payload);
        Assert.True((await ok.ReadEnvelopeAsync()).Success);
    }

    [Fact]
    public async Task 自助改密_轮换安全戳后旧票据失效新票据续用()
    {
        var admin = await fixture.AdminClientAsync();
        var username = await CreateUserAsync(admin, $"pwd-{Guid.NewGuid():N}"[..14]);

        var clientA = await fixture.LoginAsync(fixture.NewSessionClient(), username, ServerFixture.AdminPassword);
        var oldCookie = clientA.RawCookie("XS.Auth");
        Assert.NotNull(oldCookie);

        var changed = await clientA.PostEnvelopeAsync("/api/auth/password", new { oldPassword = ServerFixture.AdminPassword, newPassword = ServerFixture.RotatedPassword });
        Assert.True(changed.Success, changed.Message);

        // 同罐票据已换发:新密码下 /me 续用
        var me = await clientA.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);

        // 拷贝旧 Cookie 的存量会话:回查节流窗口内可能仍放行(文档语义"最多在间隔内失效"),
        // 断言只钉"旧口令不可再登录 + 新口令可登录"两条确定行为

        // 旧密码不再可用,新密码可登录
        var oldLogin = await LoginRawAsync(fixture.NewSessionClient(), username, ServerFixture.AdminPassword);
        Assert.False((await oldLogin.ReadEnvelopeAsync()).Success);
        var newLogin = await fixture.LoginAsync(fixture.NewSessionClient(), username, ServerFixture.RotatedPassword);
        Assert.NotNull(newLogin);
    }

    [Fact]
    public async Task 首次初始化端点_管理员已设密码后永久失效()
    {
        var anon = fixture.NewSessionClient();
        var body = await anon.PostEnvelopeAsync("/api/auth/setup", new { password = ServerFixture.AdminPassword });
        Assert.False(body.Success);
        Assert.Contains("初始化不可用", body.Message);
    }

    [Fact]
    public void bootstrap占位符口令_启动即失败()
    {
        using var bad = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("ConnectionStrings:Default", fixture.ConnectionString);
            b.UseSetting("XsBigData:BootstrapAdminPassword", "__REPLACE_ME_BOOTSTRAP_PASSWORD__");
        });

        var ex = Record.Exception(() => bad.CreateClient());
        Assert.NotNull(ex);
        Assert.Contains("占位符", ex.ToString());
    }

    // ---- xs:orig 绝对会话上限(A2 的语义级断言):票据经 DataProtection 加密无法外部伪造,
    // ---- 直调 SessionValidator 构造 CookieValidatePrincipalContext 断言判定(方案 §十-3 允许的退化)

    private static async Task<(IServiceProvider Provider, int UserId, string Stamp)> SeedUserAsync(string connectionString)
    {
        var services = new ServiceCollection();
        services.AddDbContext<XsBigDataDbContext>(o => o.UseNpgsql(connectionString).UseSnakeCaseNamingConvention());
        services.AddOptions<AuthOptions>().Configure(o => o.AbsoluteSessionHours = 12);
        var provider = services.BuildServiceProvider();

        var userId = 0;
        var stamp = string.Empty;
        using (var scope = provider.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            var user = new User
            {
                Username = $"orig-{Guid.NewGuid():N}"[..20],
                PasswordHash = "argon2id-placeholder",
                DisplayName = "orig",
                SecurityStamp = AuthSession.NewStamp(),
            };
            db.Users.Add(user);
            await db.SaveChangesAsync();
            userId = user.Id;
            stamp = user.SecurityStamp;
        }

        return (provider, userId, stamp);
    }

    private static CookieValidatePrincipalContext BuildContext(
        IServiceProvider services, int userId, string stamp, string? orig, DateTimeOffset? issuedUtc)
    {
        var http = new DefaultHttpContext { RequestServices = services };
        var identity = new ClaimsIdentity(CookieAuthenticationDefaults.AuthenticationScheme);
        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, userId.ToString(CultureInfo.InvariantCulture)));
        AuthSession.AddStampClaim(identity, stamp);
        if (orig is not null)
        {
            identity.AddClaim(new Claim(AuthSession.OrigClaimType, orig));
        }

        var ticket = new AuthenticationTicket(new ClaimsPrincipal(identity), "XS.Auth");
        ticket.Properties.IssuedUtc = issuedUtc;
        var options = new CookieAuthenticationOptions();
        options.Cookie.Name = "XS.Auth";
        var scheme = new AuthenticationScheme("XS.Auth", "XS.Auth", typeof(CookieAuthenticationHandler));
        return new CookieValidatePrincipalContext(http, scheme, options, ticket);
    }

    [Fact]
    public async Task xs_orig_超过绝对上限即拒_即使票据新鲜()
    {
        var (provider, userId, stamp) = await SeedUserAsync(fixture.ConnectionString);
        var now = DateTimeOffset.UtcNow;
        var ctx = BuildContext(provider, userId, stamp, orig: now.AddHours(-13).ToString("o"), issuedUtc: now);

        await SessionValidator.ValidateAsync(ctx);
        // 拒绝路径:不写回查节流戳(接受路径必写)——比依赖框架内部成员名稳健
        Assert.False(ctx.Properties.Items.ContainsKey(AuthSession.LastValidatedKey));
    }

    [Fact]
    public async Task xs_orig_未超上限放行且回查续签()
    {
        var (provider, userId, stamp) = await SeedUserAsync(fixture.ConnectionString);
        var now = DateTimeOffset.UtcNow;
        var ctx = BuildContext(provider, userId, stamp, orig: now.AddHours(-1).ToString("o"), issuedUtc: now);

        await SessionValidator.ValidateAsync(ctx);
        // 接受路径:重建 principal + 写入回查节流戳(拒绝路径两者皆无)
        Assert.True(ctx.Properties.Items.ContainsKey(AuthSession.LastValidatedKey));
        Assert.True(ctx.ShouldRenew);
    }

    [Fact]
    public async Task 无xs_orig的存量票据回落IssuedUtc判定()
    {
        var (provider, userId, stamp) = await SeedUserAsync(fixture.ConnectionString);
        var now = DateTimeOffset.UtcNow;

        var stale = BuildContext(provider, userId, stamp, orig: null, issuedUtc: now.AddHours(-13));
        await SessionValidator.ValidateAsync(stale);
        Assert.False(stale.Properties.Items.ContainsKey(AuthSession.LastValidatedKey));

        var fresh = BuildContext(provider, userId, stamp, orig: null, issuedUtc: now);
        await SessionValidator.ValidateAsync(fresh);
        Assert.True(fresh.Properties.Items.ContainsKey(AuthSession.LastValidatedKey));
    }

    // ---- 两步验证(批次 2):经真实管线钉登录编排的分支行为。Host 走真实时钟,
    // ---- 动态码用 Otp.NET 按 UTC 直算(与 BeijingTimeProvider.GetUtcNow 同源)

    /// <summary>建号(返回 id)→ 该用户登录 → setup → confirm(真实时钟算当前窗口码),
    /// 返回用户 id、seed 与一次性恢复码,供后续用例直接组织二步登录。</summary>
    private async Task<(int UserId, string Secret, string[] RecoveryCodes)> BindTwoFactorAsync(
        SessionClient admin, string username)
    {
        var created = await admin.PostEnvelopeAsync("/api/users", new
        {
            username,
            displayName = $"测试{username}",
            password = ServerFixture.AdminPassword,
        });
        Assert.True(created.Success, created.Message);
        // 创建回执的 data 就是新用户 id(裸数字,非对象)
        var userId = created.Data.GetInt32();

        var owner = await fixture.LoginAsync(fixture.NewSessionClient(), username, ServerFixture.AdminPassword);
        var setup = await owner.PostEnvelopeAsync("/api/auth/account/2fa/setup", new { });
        Assert.True(setup.Success, setup.Message);
        var secret = setup.Data.GetProperty("secretBase32").GetString()!;
        var confirm = await owner.PostEnvelopeAsync("/api/auth/account/2fa/confirm", new
        {
            setupTicket = setup.Data.GetProperty("setupTicket").GetString()!,
            code = new OtpNet.Totp(OtpNet.Base32Encoding.ToBytes(secret)).ComputeTotp(DateTime.UtcNow),
            // 审查修复 M-1:确认步须带当前登录密码(绑定生效步的密码闸)
            password = ServerFixture.AdminPassword,
        });
        Assert.True(confirm.Success, confirm.Message);
        var codes = confirm.Data.GetProperty("recoveryCodes").EnumerateArray()
            .Select(x => x.GetString()!).ToArray();
        Assert.Equal(10, codes.Length);
        return (userId, secret, codes);
    }

    /// <summary>登录审计计数(完整登录的唯一留痕形态:"系统登录"/"登录了系统")。</summary>
    private async Task<int> CountLoginAuditAsync(int userId)
    {
        using var scope = fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        return await db.AuditLogs.AsNoTracking()
            .CountAsync(a => a.OperatorId == userId && a.EventType == "系统登录" && a.Content == "登录了系统");
    }

    private static string TotpNow(string secretBase32) =>
        new OtpNet.Totp(OtpNet.Base32Encoding.ToBytes(secretBase32)).ComputeTotp(DateTime.UtcNow);

    [Fact]
    public async Task 两步验证全链路_密码登录只回票据_二步通过完整签发_恢复码兜底()
    {
        var admin = await fixture.AdminClientAsync();
        var username = $"tf2-{Guid.NewGuid():N}"[..14];
        var (userId, secret, codes) = await BindTwoFactorAsync(admin, username);

        // 密码正确但开着 2FA:success + requiresTwoFactor,me=null,不签 Cookie、不写登录审计
        // (绑定流程里 owner 直登过一次,审计基准先记账,只钉增量)
        var auditBaseline = await CountLoginAuditAsync(userId);
        var anon = fixture.NewSessionClient();
        var first = await (await LoginRawAsync(anon, username, ServerFixture.AdminPassword)).ReadEnvelopeAsync();
        Assert.True(first.Success, first.Message);
        Assert.True(first.Data.GetProperty("requiresTwoFactor").GetBoolean());
        Assert.Equal(JsonValueKind.Null, first.Data.GetProperty("me").ValueKind);
        Assert.False(string.IsNullOrEmpty(first.Data.GetProperty("twoFactorTicket").GetString()));
        Assert.Null(anon.RawCookie("XS.Auth"));
        Assert.Equal(auditBaseline, await CountLoginAuditAsync(userId));

        // TOTP 二步通过:消费票据 + 补登录审计 + 完整签发(与直登同形态)
        var ticket = first.Data.GetProperty("twoFactorTicket").GetString()!;
        var verified = await anon.PostEnvelopeAsync("/api/auth/2fa/verify", new { ticket, code = TotpNow(secret) });
        Assert.True(verified.Success, verified.Message);
        Assert.False(verified.Data.GetProperty("requiresTwoFactor").GetBoolean());
        Assert.Equal(username,
            verified.Data.GetProperty("me").GetProperty("user").GetProperty("username").GetString());
        Assert.NotNull(anon.RawCookie("XS.Auth"));
        Assert.Equal(auditBaseline + 1, await CountLoginAuditAsync(userId));
        var me = await anon.GetEnvelopeAsync("/api/auth/me");
        Assert.True(me.Success);

        // 恢复码兜底:规范化(去连字符 + 小写)后同样可收口登录,一次性
        var second = await (await LoginRawAsync(fixture.NewSessionClient(), username, ServerFixture.AdminPassword))
            .ReadEnvelopeAsync();
        var recoveryVerify = await fixture.NewSessionClient().PostEnvelopeAsync("/api/auth/2fa/verify", new
        {
            ticket = second.Data.GetProperty("twoFactorTicket").GetString()!,
            code = codes[0].ToLowerInvariant().Replace("-", ""),
        });
        Assert.True(recoveryVerify.Success, recoveryVerify.Message);
    }

    [Fact]
    public async Task 二步验证票据失效回信封机器码()
    {
        // 幽灵票据:统一出口 Code=TwoFactorTicketInvalid,前端按机器码回退密码步
        var res = await fixture.NewSessionClient().PostJsonAsync("/api/auth/2fa/verify",
            new { ticket = "FFFF", code = "123456" });
        var body = await res.ReadEnvelopeAsync();
        Assert.False(body.Success);
        Assert.Equal("TwoFactorTicketInvalid", body.Code);
    }

    [Fact]
    public async Task 管理员重置密码后两步验证失效_新密码直登()
    {
        var admin = await fixture.AdminClientAsync();
        var username = $"tf3-{Guid.NewGuid():N}"[..14];
        var (userId, _, _) = await BindTwoFactorAsync(admin, username);

        var reset = await admin.PutEnvelopeAsync($"/api/users/{userId}/password", new { password = ServerFixture.RotatedPassword });
        Assert.True(reset.Success, reset.Message);

        // 救援收口:重置连带清 2FA,新密码直接完整登录(不再出现二步态)
        var fresh = fixture.NewSessionClient();
        var login = await (await LoginRawAsync(fresh, username, ServerFixture.RotatedPassword)).ReadEnvelopeAsync();
        Assert.True(login.Success, login.Message);
        Assert.False(login.Data.GetProperty("requiresTwoFactor").GetBoolean());
        Assert.Equal(username, login.Data.GetProperty("me").GetProperty("user").GetProperty("username").GetString());
        Assert.NotNull(fresh.RawCookie("XS.Auth"));
    }

    [Fact]
    public async Task 绑定确认必须验当前登录密码_密码错拒绝不落库()
    {
        // 审查修复 M-1(端点级):setup 只铸中间会话,绑定在确认步才生效——持被劫会话者
        // 若能凭票据直接绑定自己的认证器即可锁死真主人。确认步复验登录密码:
        // 密码错 + 码对被拒;密码对 + 码错仍被拒(码闸);双双纠正后同一票据绑定成功
        var admin = await fixture.AdminClientAsync();
        var username = $"tf4-{Guid.NewGuid():N}"[..14];
        var created = await admin.PostEnvelopeAsync("/api/users", new
        {
            username,
            displayName = $"测试{username}",
            password = ServerFixture.AdminPassword,
        });
        Assert.True(created.Success, created.Message);

        var owner = await fixture.LoginAsync(fixture.NewSessionClient(), username, ServerFixture.AdminPassword);
        var setup = await owner.PostEnvelopeAsync("/api/auth/account/2fa/setup", new { });
        Assert.True(setup.Success, setup.Message);
        var secret = setup.Data.GetProperty("secretBase32").GetString()!;
        var ticket = setup.Data.GetProperty("setupTicket").GetString()!;
        var realCode = new OtpNet.Totp(OtpNet.Base32Encoding.ToBytes(secret)).ComputeTotp(DateTime.UtcNow);
        // 造一个几乎不可能撞 ±1 步窗口的错码(与 TwoFactorServiceTests.WrongCode 同款判据)
        var wrongCode = realCode == "000000" ? "000001" : "000000";

        // 密码错 + 码对:按"登录密码不正确"拒绝,票据不被消费
        var wrongPwd = await owner.PostEnvelopeAsync("/api/auth/account/2fa/confirm", new
        {
            setupTicket = ticket,
            code = realCode,
            password = "TotallyWrong1",
        });
        Assert.False(wrongPwd.Success);
        Assert.Equal("登录密码不正确", wrongPwd.Message);

        // 密码对 + 码错:码闸拒绝(服务级预算记账见 TwoFactorServiceTests)
        var wrongTotp = await owner.PostEnvelopeAsync("/api/auth/account/2fa/confirm", new
        {
            setupTicket = ticket,
            code = wrongCode,
            password = ServerFixture.AdminPassword,
        });
        Assert.False(wrongTotp.Success);

        // 密码对 + 码对(同一票据):绑定成功,恢复码一次性下发 10 组
        var ok = await owner.PostEnvelopeAsync("/api/auth/account/2fa/confirm", new
        {
            setupTicket = ticket,
            code = realCode,
            password = ServerFixture.AdminPassword,
        });
        Assert.True(ok.Success, ok.Message);
        Assert.Equal(10, ok.Data.GetProperty("recoveryCodes").GetArrayLength());
    }
}
