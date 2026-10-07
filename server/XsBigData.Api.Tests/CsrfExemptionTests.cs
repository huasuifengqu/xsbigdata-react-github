using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using Xunit.Abstractions;

using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 审查修复 2026-10-07 A-2 配套架构测试:CSRF 写方法豁免清单钉死(豁免前缀自 Program.cs
/// 内联段常量化到 <see cref="CsrfMiddleware.ExemptWritePrefixes"/> 后的防漂移双保险)。
/// ① 路由表反查:每个豁免前缀必须在 EndpointDataSource 中真实存在匹配端点——豁免是
///    安全例外,例外指向的路由一旦改名/移除,清单就漂移成"永不命中的死条目",既拦不住
///    该拦的、也掩盖了"豁免已无对象"这一事实,这里让漂移在 CI 红灯;
/// ② 清单快照:增删豁免必须显式修改本测试,杜绝"顺手加一条豁免"无评审静默过闸。
/// 匹配语义与中间件一致(PathString.StartsWithSegments 分段边界:命中前缀后必须紧跟分隔符
/// 或结尾,故 /api/auth/setup 不会误吞 /api/auth/setup-state)。
/// 依赖本机可达的 PostgreSQL(Program 启动期执行迁移与种子);无库环境空过不误报。
/// </summary>
public class CsrfExemptionTests(ITestOutputHelper output)
{
    /// <summary>
    /// 快照基线(与 <see cref="CsrfMiddleware.ExemptWritePrefixes"/> 一一对应,顺序无关但按
    /// 中间件原文排序;每行注明豁免对象,增删前缀时同步维护)。
    /// 注意 /api/auth/2fa 只覆盖匿名收码端点 POST /api/auth/2fa/verify;登录态自助管理面
    /// /api/auth/account/2fa/* 不在豁免前缀内,照常校验防伪令牌。
    /// </summary>
    private static readonly string[] ExpectedExemptions =
    [
        "/api/auth/login",           // 管理端登录
        "/api/auth/setup",           // 首次运行初始化
        "/api/auth/2fa",             // 登录二步验证收码
        "/api/portal/auth/login",    // 门户登录
        "/api/portal/auth/register", // 门户注册
    ];

    [Fact]
    public void 豁免清单快照_增删豁免必须同步修改本测试()
    {
        Assert.Equal(ExpectedExemptions, CsrfMiddleware.ExemptWritePrefixes);
        // 引导端点是 GET 特例(中间件直接拦截回 204,路由表中无对应端点),单独钉死,
        // 防止有人误把它加进写方法豁免清单或改路径后忘记同步中间件
        Assert.Equal("/api/auth/csrf", CsrfMiddleware.BootstrapPath);
    }

    [Fact]
    public async Task 每个豁免前缀在路由表中都有真实匹配端点()
    {
        if (!await PostgresTestDatabase.EnsureAvailableAsync())
        {
            output.WriteLine("PostgreSQL 不可达,跳过 CSRF 豁免路由表反查(无库环境)。");
            return;
        }

        await using var factory = new WebApplicationFactory<Program>();
        _ = factory.CreateClient(); // 触发 Host 构建与端点装配
        var endpoints = factory.Services.GetRequiredService<EndpointDataSource>().Endpoints;

        var routeTexts = endpoints.OfType<RouteEndpoint>()
            .Select(e => e.RoutePattern.RawText
                ?? e.Metadata.GetMetadata<IRouteDiagnosticsMetadata>()?.Route
                ?? string.Empty)
            .Where(t => t.Length > 0)
            .ToList();

        Assert.NotEmpty(routeTexts);

        var deadPrefixes = new List<string>();
        foreach (var prefix in CsrfMiddleware.ExemptWritePrefixes)
        {
            var matches = routeTexts
                .Where(t => t.Equals(prefix, StringComparison.OrdinalIgnoreCase)
                    || t.StartsWith(prefix + "/", StringComparison.OrdinalIgnoreCase))
                .ToList();
            if (matches.Count == 0)
            {
                deadPrefixes.Add(prefix);
            }
            else
            {
                output.WriteLine($"豁免前缀 {prefix} 命中路由:{string.Join(", ", matches)}");
            }
        }

        Assert.True(deadPrefixes.Count == 0,
            "以下 CSRF 豁免前缀在路由表中已无匹配端点(端点改名/移除后豁免漂移成死条目,"
            + "请同步更新 CsrfMiddleware.ExemptWritePrefixes 与 CsrfExemptionTests 快照):\n"
            + string.Join("\n", deadPrefixes));
    }
}
