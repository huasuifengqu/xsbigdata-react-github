using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using System.Security.Claims;
using XsBigData.Api.Features.EtlGovernance;
using XsBigData.Api.Features.Portal;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// CSRF 防护中间件(安全审查 HIGH 第 2 条;审查修复 2026-10-07 A-2 自 Program.cs 内联段提取,
/// 与 SecurityHeaders/PasswordDerivationGate 同型的静态类 + UseXxx 扩展,行为与原实现一致——
/// swapped 双 token 语义、豁免判定、令牌签发时机均未改):
/// 1) 页面/静态资源 GET 且 Accept 为 HTML 导航时顺手签发令牌对(SPA 首载即获得 token,无需独立端点);
/// 2) /api/auth/csrf 令牌引导端点(CSRF-DEV):前后端分离调试时(Vite :5173)页面 HTML 由 Vite 返回,
///    上面的导航签发分支永不触发——由本路径显式签发,签发后固定回 204;
/// 3) /api 下的 POST、PUT、DELETE、PATCH 校验防伪令牌。匿名认证入口的豁免见
///    <see cref="ExemptWritePrefixes"/>，另豁免仅使用机器密钥的内部补建分区 POST。
/// 挂载位置:认证/授权/限流之后、派生闸与幂等闸之前(次序因果见 Program.cs 管线注释)。
/// </summary>
public static class CsrfMiddleware
{
    /// <summary>
    /// /api 下非安全方法的豁免前缀(StartsWithSegments 分段边界语义:命中前缀后必须紧跟分隔符
    /// 或字符串结尾,故 /api/auth/setup 不会吞掉 /api/auth/setup-state 之类兄弟路由)。
    /// 共同豁免前提:均为匿名端点且收的是 JSON——跨站表单发不出 application/json,
    /// 且端点内显式校验 content-type 钉死该前提(审查 L-3);登录前令牌对尚未就绪,无法参与双提交。
    /// 注意:登录态自助管理面 /api/auth/account/2fa/* 在 /api/auth/account 前缀下,
    /// 不受 /api/auth/2fa 豁免影响,照常校验。
    /// 新增/移除豁免必须同步修改 CsrfExemptionTests(清单快照 + 路由表反查),防端点改名后豁免漂移成死条目。
    /// </summary>
    public static IReadOnlyList<string> ExemptWritePrefixes { get; } =
    [
        "/api/auth/login",           // 管理端登录(匿名)
        "/api/auth/setup",           // 首次运行初始化(匿名;POST /api/auth/setup)
        "/api/auth/2fa",             // 登录二步验证收码(匿名;POST /api/auth/2fa/verify)
        "/api/portal/auth/login",    // 门户登录(匿名)
        "/api/portal/auth/register", // 门户注册(匿名)
    ];

    /// <summary>令牌引导端点路径(本中间件直接拦截,路由表中不存在对应端点;行为由 HostStartupSmokeTests 钉死)。</summary>
    public const string BootstrapPath = "/api/auth/csrf";

    /// <summary>把 CSRF 校验/令牌签发段挂到请求管线上(原 Program.cs 内联段的等价提取)。</summary>
    public static WebApplication UseCsrfProtection(this WebApplication app)
    {
        // XSRF-REQUEST cookie 的 Secure 标志对齐认证 Cookie 的环境口径(审查 XS-SEC-05)
        var isDevelopment = app.Environment.IsDevelopment();

        app.Use(async (ctx, next) =>
        {
            var isUnsafe = HttpMethods.IsPost(ctx.Request.Method) || HttpMethods.IsPut(ctx.Request.Method)
                || HttpMethods.IsDelete(ctx.Request.Method) || HttpMethods.IsPatch(ctx.Request.Method);
            var path = ctx.Request.Path;
            var isCsrfBootstrap = HttpMethods.IsGet(ctx.Request.Method)
                && path.StartsWithSegments(BootstrapPath);

            // 豁免判定:任一前缀命中即跳过校验(数组顺序不影响判定结果)
            // 分区端点只接受机器密钥。豁免限这个 POST，浏览器写入路径仍校验令牌。
            var isPartitionRequest = HttpMethods.IsPost(ctx.Request.Method)
                && path.Equals(new PathString(PartitionRequestEndpoints.EnsurePath));
            var isExempt = isPartitionRequest || ExemptWritePrefixes.Any(p => path.StartsWithSegments(p));
            if (isUnsafe && path.StartsWithSegments("/api") && !isExempt)
            {
                // 门户 login/register 的豁免前提与管理端相同:跨站表单发不出 application/json,
                // 且端点内显式校验 content-type(PortalAuthEndpoints,审查 L-3 同款钉死);验证码在共享数据库一次性消费
                // 门户登出允许匿名，授权阶段不会选门户方案。防伪仍与门户 /auth/state 的签发主体一致。
                if (path.StartsWithSegments("/api/portal/auth/logout"))
                {
                    var portal = await ctx.AuthenticateAsync(PortalAuth.SchemeName);
                    ctx.User = portal.Principal ?? new ClaimsPrincipal(new ClaimsIdentity());
                }
                var antiforgery = ctx.RequestServices.GetRequiredService<IAntiforgery>();
                if (!await antiforgery.IsRequestValidAsync(ctx))
                {
                    ctx.Response.StatusCode = StatusCodes.Status400BadRequest;
                    await ctx.Response.WriteAsJsonAsync(new { message = "防伪令牌缺失或无效,请刷新页面后重试" });
                    return;
                }
            }
            else if (isCsrfBootstrap
                || (HttpMethods.IsGet(ctx.Request.Method) && !path.StartsWithSegments("/api") && AcceptsHtml(ctx)))
            {
                // CSRF 修复(根因见 aspnetcore 源码 DefaultAntiforgeryTokenGenerator.TryValidateTokenSet):
                // 校验要求 header 里是 request 形态令牌(IsCookieToken=false,载荷含当前用户名),cookie 里是
                // cookie 形态(IsCookieToken=true)——前端原把 cookie 值原样放进 header,登录态下必报
                // "cookie token and request token were swapped"。此处把 GetAndStoreTokens 生成的 request token
                // 经 JS 可读的专用 cookie 下发(XSRF-REQUEST),前端从它读取后放入 X-XSRF-TOKEN 头;
                // cookie 形态令牌(XSRF-TOKEN)由 GetAndStoreTokens 内部维护(缺失时自动签发),不受影响。
                //
                // 审查 XS-PERF-10:签发门禁到 HTML 导航(Accept 头含 text/html)——原实现 SPA 首屏数十个
                // 指纹静态资产各做一次数据保护/HMAC 运算并附加 Set-Cookie,纯开销且阻碍 CDN 缓存;
                // 写请求的令牌校验不受影响(校验只认令牌对,不要求由哪个请求签发;门户 origin 由 /state 补签)
                var tokens = ctx.RequestServices.GetRequiredService<IAntiforgery>().GetAndStoreTokens(ctx);
                if (!string.IsNullOrEmpty(tokens.RequestToken))
                {
                    ctx.Response.Cookies.Append("XSRF-REQUEST", tokens.RequestToken, new CookieOptions
                    {
                        HttpOnly = false, // 需前端 JS 读取后随请求头回传
                        SameSite = SameSiteMode.Strict,
                        Secure = !isDevelopment,
                        IsEssential = true,
                    });
                }

                if (isCsrfBootstrap)
                {
                    // 引导端点到此为止:不落 SPA fallback 与 /api 404 兜底,固定 204 空体
                    ctx.Response.StatusCode = StatusCodes.Status204NoContent;
                    return;
                }
            }

            await next();
        });

        return app;
    }

    // 审查 XS-PERF-10:GET 是否为页面导航。SPA 资产(img/js/css/指纹文件)的 Accept 不含 text/html,跳过签发。
    // /alert-hub(SignalR negotiate)不在 /api 前缀内,天然不进写校验分支——其豁免的安全性依赖认证
    // cookie 保持 SameSite=Lax/Strict(见 ServiceRegistration 的 AddCookie 处,禁止改为 None:
    // 跨站 POST 不携带 Lax cookie,若改 None 必须同步给 negotiate 加防伪令牌校验,豁免才会继续成立)
    private static bool AcceptsHtml(HttpContext ctx) =>
        ctx.Request.Headers.Accept.ToString().Contains("text/html", StringComparison.OrdinalIgnoreCase);
}
