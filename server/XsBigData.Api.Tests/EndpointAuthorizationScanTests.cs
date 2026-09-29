using System.Net.Sockets;
using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Xunit;
using Xunit.Abstractions;

namespace XsBigData.Api.Tests;

/// <summary>
/// 安全审查 S1(2026-09-12)配套架构测试:全局兜底授权策略(默认拒绝)落地后,
/// 扫描全部路由端点,断言每个端点要么持有授权元数据(IAuthorizeData,含组级继承),
/// 要么显式 .AllowAnonymous()——防止"新增端点忘写授权"静默回归为匿名可达。
/// 依赖本机可达的 PostgreSQL(Program 启动期执行迁移与种子);无库环境空过不误报。
/// </summary>
public class EndpointAuthorizationScanTests(ITestOutputHelper output)
{
    [Fact]
    public async Task 所有端点必须有授权元数据或显式匿名声明()
    {
        if (!await DatabaseReachableAsync())
        {
            output.WriteLine("PostgreSQL 不可达,跳过端点授权扫描(无库环境)。");
            return;
        }

        await using var factory = new WebApplicationFactory<Program>();
        _ = factory.CreateClient(); // 触发 Host 构建
        var endpoints = factory.Services.GetRequiredService<EndpointDataSource>().Endpoints;
        var isDevelopment = factory.Services.GetRequiredService<Microsoft.AspNetCore.Hosting.IWebHostEnvironment>()
            .IsDevelopment();

        var offenders = new List<string>();
        foreach (var endpoint in endpoints.OfType<RouteEndpoint>())
        {
            // .NET 10 StaticAssets 在 Development 下内部注册的 {**path:file} 兜底
            // (StaticAssetDevelopmentRuntimeHandler:伺服启动后新增的 wwwroot 文件),
            // 不经过 MapStaticAssets 返回的 builder,无法挂 AllowAnonymous;dev-only 且
            // 内容为公开静态资产,生产环境不注册此端点——此处显式豁免
            if (isDevelopment && endpoint.DisplayName == "Fallback {**path:file}")
            {
                continue;
            }

            // SignalR /alert-hub 等动态端点与 /api/{**_} 兜底同样纳入检查;
            // HTTP 方法在 IHttpMethodMetadata 上,不在 RouteEndpoint 本体
            var methods = endpoint.Metadata.GetMetadata<IHttpMethodMetadata>() is { } httpMeta
                ? string.Join('|', httpMeta.HttpMethods)
                : "HUB";
            if (endpoint.Metadata.GetMetadata<IAuthorizeData>() is null
                && endpoint.Metadata.GetMetadata<IAllowAnonymous>() is null)
            {
                offenders.Add($"{methods} {endpoint.RoutePattern.RawText} [{endpoint.DisplayName}]");
            }
        }

        Assert.True(offenders.Count == 0,
            "以下端点既无授权元数据也未显式 AllowAnonymous(违反 S1 默认拒绝):\n" + string.Join("\n", offenders));
    }

    /// <summary>安全审查 S3 回归:匿名 /api/health 只回 status,不回 checks 明细。</summary>
    [Fact]
    public async Task 匿名健康检查不回传checks明细()
    {
        if (!await DatabaseReachableAsync())
        {
            output.WriteLine("PostgreSQL 不可达,跳过健康检查脱敏冒烟(无库环境)。");
            return;
        }

        await using var factory = new WebApplicationFactory<Program>();
        var client = factory.CreateClient();
        var health = await client.GetAsync("/api/health");
        Assert.Equal(System.Net.HttpStatusCode.OK, health.StatusCode);
        var body = await health.Content.ReadAsStringAsync();
        Assert.Contains("status", body);
        Assert.DoesNotContain("checks", body);
        Assert.DoesNotContain("description", body);
    }

    /// <summary>库可用性解析单点在 PostgresTestDatabase(显式连接串 → appsettings 端点 → Testcontainers 容器)。</summary>
    private static Task<bool> DatabaseReachableAsync() => PostgresTestDatabase.EnsureAvailableAsync();
}
