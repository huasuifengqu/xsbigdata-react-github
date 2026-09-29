using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;
using Xunit.Abstractions;

namespace XsBigData.Api.Tests;

/// <summary>
/// Host 启动冒烟测试(审查 M-6):C-1("能编译、63 个单测全绿,但启动即崩")暴露出构建与
/// 现有单元测试都不执行顶层启动语句——这里真实构建并启动完整 Host(含启动期迁移 + 幂等种子),
/// 以 /api/health 探活,并抽查未认证 API 请求回 401 的认证管线装配。
/// 依赖本机可达的 PostgreSQL;库不可达(典型为无库 CI)时退化为空过,不误报;
/// 有库环境(开发机/发布机)上启动回归必然暴露。
/// </summary>
public class HostStartupSmokeTests(ITestOutputHelper output)
{
    [Fact]
    public async Task 完整Host可启动且健康检查探活()
    {
        if (!await DatabaseReachableAsync())
        {
            output.WriteLine("PostgreSQL 不可达,跳过启动冒烟(无库环境)。");
            return;
        }

        await using var factory = new WebApplicationFactory<Program>();
        var client = factory.CreateClient();

        var health = await client.GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        var body = await health.Content.ReadAsStringAsync();
        Assert.Contains("ok", body);

        // 认证管线:未登录访问受保护 API 必须是 401(JSON),而非重定向或 200
        var unauthorized = await client.GetAsync("/api/users");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
    }

    /// <summary>
    /// CSRF-DEV 回归(2026-09-11):令牌引导端点必须签发 XSRF-REQUEST/XSRF-TOKEN 并短 204。
    /// 前后端分离调试时(Vite 独立端口)页面 HTML 不经过后端,原签发分支永不触发,前端读不到令牌,
    /// 所有写操作恒 400「防伪令牌缺失或无效」;该端点即为此提供的显式签发通道。
    /// </summary>
    [Fact]
    public async Task 令牌引导端点签发XSRF_TOKEN且返回204()
    {
        if (!await DatabaseReachableAsync())
        {
            output.WriteLine("PostgreSQL 不可达,跳过令牌引导冒烟(无库环境)。");
            return;
        }

        await using var factory = new WebApplicationFactory<Program>();
        var client = factory.CreateClient();

        var response = await client.GetAsync("/api/auth/csrf");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.True(response.Headers.TryGetValues("Set-Cookie", out var cookies),
            "引导响应必须携带 Set-Cookie");
        Assert.Contains(cookies!, c => c.StartsWith("XSRF-REQUEST=", StringComparison.Ordinal));
        Assert.Contains(cookies!, c => c.StartsWith("XSRF-TOKEN=", StringComparison.Ordinal));
    }

    /// <summary>库可用性解析单点在 PostgresTestDatabase(显式连接串 → appsettings 端点 → Testcontainers 容器)。</summary>
    private static Task<bool> DatabaseReachableAsync() => PostgresTestDatabase.EnsureAvailableAsync();
}
