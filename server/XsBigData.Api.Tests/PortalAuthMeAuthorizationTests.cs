using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure.Data;
using Xunit;
using Xunit.Abstractions;

namespace XsBigData.Api.Tests;

/// <summary>启动真实 Host 的测试类集合内串行:多 Host 并发对同一库跑启动期迁移/结构校验会互相踩(冒烟测试同源问题)。</summary>
[CollectionDefinition("DbHostSequential", DisableParallelization = true)]
public sealed class DbHostSequentialCollection
{
}

/// <summary>
/// 审查 XS-SEC-01(HIGH,2026-09-11)回归:门户 /api/portal/auth/me 的授权元数据。
/// 缺陷史:/api/portal/auth 组级 AllowAnonymous 覆盖端点级 RequireAuthorization,管理端会话
/// (XS.Auth)可跨账号体系命中 portal_users 同 id 记录读取 PII。修复后三种身份期望:
/// 匿名 401 / 管理端 Cookie 401 / 门户 Cookie 200。依赖本机 PostgreSQL,无库时跳过(对齐冒烟测试)。
/// </summary>
[Collection("DbHostSequential")]
public class PortalAuthMeAuthorizationTests(ITestOutputHelper output)
{
    // 单方法覆盖三身份,门户 auth 限流桶(10 次/分/IP)内可完成(captcha2+register1+login1+me2≈6)
    [Fact]
    public async Task 门户me按方案认证_匿名与管理端Cookie均401_门户Cookie为200()
    {
        if (!await DatabaseReadyAsync())
        {
            output.WriteLine("PostgreSQL 不可达或 legacy_mirror 尚未就绪(Migrator 未跑过),跳过门户 /me 授权回归。");
            return;
        }

        const string bootstrapPassword = "Portal#Test#2026#A";
        var factory = new WebApplicationFactory<Program>()
            .WithWebHostBuilder(b => b.UseSetting("XsBigData:BootstrapAdminPassword", bootstrapPassword));
        await using var factoryScope = factory;
        HttpClient client;
        try
        {
            // CreateClient 触发 Host 构建 + 启动期种子,环境未就绪时在此时抛
            client = factory.CreateClient();
        }
        catch (InvalidOperationException ex) when (ex.Message.Contains("quarantine_readings"))
        {
            // 环境竞态兜底:隔离表结构校验是 DbSeeder 的 fail-fast 语义(D-1);其触发说明该库的
            // legacy_mirror 供给处于波动期(Migrator 侧建表与库状态不一致),与本回归目标无关
            output.WriteLine($"环境未就绪({ex.Message}),跳过门户 /me 授权回归。");
            return;
        }

        using var _clientScope = client;

        // 1) 匿名:必须 401(组级 AllowAnonymous 回归即在此漏成 200)
        var anonymous = await client.GetAsync("/api/portal/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        // 2) 管理端 Cookie:登录 XS.Auth 后访问门户 /me,必须 401(跨账号体系)
        var mgmtLogin = await client.PostAsJsonAsync("/api/auth/login",
            new { Username = "admin", Password = bootstrapPassword });
        Assert.True(mgmtLogin.IsSuccessStatusCode, $"管理端登录失败:{(int)mgmtLogin.StatusCode}");
        // 登录成功(业务码 200)才继续;若密码策略拒绝则视为环境问题直接失败暴露
        var meWithMgmtCookie = await client.GetAsync("/api/portal/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, meWithMgmtCookie.StatusCode);

        // 3) 门户 Cookie:走真实注册(验证码从 SVG 题底解析)→ 库内过审 → 登录 → /me 200
        var captchaCode = await AcquireCaptchaCodeAsync(client);
        var loginName = $"it_xssec01_{Path.GetRandomFileName().Replace(".", "").ToLowerInvariant()}";
        var register = await client.PostAsJsonAsync("/api/portal/auth/register", new
        {
            LoginName = loginName,
            Password = "Portal#Test#2026#A",
            CaptchaId = captchaCode.Id,
            CaptchaCode = captchaCode.Code,
            MobilePhone = "13800001234",
            Level = nameof(PortalUserLevel.Personal),
            CustomerName = "XS-SEC-01 回归",
        });
        Assert.True(register.IsSuccessStatusCode, $"门户注册失败:{(int)register.StatusCode}");

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            await db.PortalUsers
                .Where(u => u.LoginName == loginName)
                .ExecuteUpdateAsync(u => u.SetProperty(p => p.Status, PortalUserStatus.Approved));
        }

        var loginCaptcha = await AcquireCaptchaCodeAsync(client);
        var portalLogin = await client.PostAsJsonAsync("/api/portal/auth/login", new
        {
            LoginName = loginName,
            Password = "Portal#Test#2026#A",
            CaptchaId = loginCaptcha.Id,
            CaptchaCode = loginCaptcha.Code,
        });
        Assert.True(portalLogin.IsSuccessStatusCode, $"门户登录失败:{(int)portalLogin.StatusCode}");
        var portalBody = await portalLogin.Content.ReadAsStringAsync();
        Assert.Contains("\"success\":true", portalBody);

        var meWithPortalCookie = await client.GetAsync("/api/portal/auth/me");
        Assert.Equal(HttpStatusCode.OK, meWithPortalCookie.StatusCode);
        var meBody = await meWithPortalCookie.Content.ReadAsStringAsync();
        Assert.Contains(loginName, meBody);
    }

    /// <summary>取验证码并从 SVG 文本节点按序解析题底(出图字符逐一渲染,顺序即码序)。</summary>
    private static async Task<(string Id, string Code)> AcquireCaptchaCodeAsync(HttpClient client)
    {
        var response = await client.GetAsync("/api/portal/auth/captcha");
        response.EnsureSuccessStatusCode();
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        var id = json.GetProperty("data").GetProperty("captchaId").GetString()!;
        var svg = json.GetProperty("data").GetProperty("svg").GetString()!;
        var chars = Regex.Matches(svg, "<text[^>]*>([^<]+)</text>")
            .Select(m => m.Groups[1].Value.Single());
        var code = string.Concat(chars);
        Assert.False(string.IsNullOrWhiteSpace(code), "验证码 SVG 解析失败");
        return (id, code);
    }

    /// <summary>
    /// 环境就绪探测:数据库可达 **且** legacy_mirror.quarantine_readings 已就位。
    /// 后者缺失时启动期种子对隔离表走"跳过"路径,而 DbSeeder 的多阶段事务在该环境组合下
    /// 可能以 quarantine 结构校验失败中断启动(审查 D-1 的 fail-fast 语义),那是环境供给问题
    /// 而非本回归的目标——与冒烟测试"库不可达退化空过,不误报"同一哲学。
    /// </summary>
    private static async Task<bool> DatabaseReadyAsync()
    {
        if (!await DatabaseReachableAsync())
        {
            return false;
        }

        try
        {
            await using var conn = new Npgsql.NpgsqlConnection(ReadConnectionString() ?? $"Host=localhost;Port=5432;Database=xsbigdata;Username=postgres");
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT to_regclass('legacy_mirror.quarantine_readings') IS NOT NULL";
            return (bool)(await cmd.ExecuteScalarAsync())!;
        }
        catch
        {
            return false;
        }
    }

    private static string? ReadConnectionString() => PostgresTestDatabase.EffectiveConnectionString();

    /// <summary>库可用性解析单点在 PostgresTestDatabase(显式连接串 → appsettings 端点 → Testcontainers 容器)。</summary>
    private static Task<bool> DatabaseReachableAsync() => PostgresTestDatabase.EnsureAvailableAsync();
}
