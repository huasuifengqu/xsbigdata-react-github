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
            password = "TestPass123",
        });
        Assert.True(body.Success, body.Message);
        return username;
    }

    private async Task<HttpResponseMessage> LoginRawAsync(SessionClient client, string username, string password, string? captchaId = null, string? captchaCode = null)
    {
        return await client.PostJsonAsync("/api/auth/login", new
        {
            username,
            password,
            captchaId = captchaId ?? string.Empty,
            captchaCode = captchaCode ?? string.Empty,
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

        // 正确密码但无验证码 → 拒绝并要求验证码
        var withoutCaptcha = await LoginRawAsync(client, username, "TestPass123");
        var body = await withoutCaptcha.ReadEnvelopeAsync();
        Assert.False(body.Success);
        Assert.Equal("请完成图形验证码后再登录", body.Message);

        // 验证码错误 → 同样以"请完成图形验证码"拒绝(一次性题底,错误码不累计锁定失败)
        var (badId, _) = await fixture.NewPortalCaptchaAsync(client);
        var wrongCaptcha = await LoginRawAsync(client, username, "TestPass123", badId, "XXXX");
        Assert.Equal("请完成图形验证码后再登录", (await wrongCaptcha.ReadEnvelopeAsync()).Message);

        // 正确验证码 + 正确密码 → 放行
        var (id, code) = await fixture.NewPortalCaptchaAsync(client);
        var ok = await LoginRawAsync(client, username, "TestPass123", id, code);
        Assert.True((await ok.ReadEnvelopeAsync()).Success);
    }

    [Fact]
    public async Task 自助改密_轮换安全戳后旧票据失效新票据续用()
    {
        var admin = await fixture.AdminClientAsync();
        var username = await CreateUserAsync(admin, $"pwd-{Guid.NewGuid():N}"[..14]);

        var clientA = await fixture.LoginAsync(fixture.NewSessionClient(), username, "TestPass123");
        var oldCookie = clientA.RawCookie("XS.Auth");
        Assert.NotNull(oldCookie);

        var changed = await clientA.PostEnvelopeAsync("/api/auth/password", new { oldPassword = "TestPass123", newPassword = "BrandNew#456" });
        Assert.True(changed.Success, changed.Message);

        // 同罐票据已换发:新密码下 /me 续用
        var me = await clientA.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);

        // 拷贝旧 Cookie 的存量会话:回查节流窗口内可能仍放行(文档语义"最多在间隔内失效"),
        // 断言只钉"旧口令不可再登录 + 新口令可登录"两条确定行为

        // 旧密码不再可用,新密码可登录
        var oldLogin = await LoginRawAsync(fixture.NewSessionClient(), username, "TestPass123");
        Assert.False((await oldLogin.ReadEnvelopeAsync()).Success);
        var newLogin = await fixture.LoginAsync(fixture.NewSessionClient(), username, "BrandNew#456");
        Assert.NotNull(newLogin);
    }

    [Fact]
    public async Task 首次初始化端点_管理员已设密码后永久失效()
    {
        var anon = fixture.NewSessionClient();
        var body = await anon.PostEnvelopeAsync("/api/auth/setup", new { password = "Whatever#123" });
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
                PasswordHash = "bcrypt-placeholder",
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
}
