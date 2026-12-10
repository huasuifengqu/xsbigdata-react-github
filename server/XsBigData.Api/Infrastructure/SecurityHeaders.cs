using Microsoft.Extensions.Options;

namespace XsBigData.Api.Infrastructure;

/// <summary>安全响应头选项(配置节 Security)。</summary>
public sealed class SecurityHeadersOptions
{
    public const string SectionName = "Security";

    /// <summary>
    /// Content-Security-Policy 完整值;置空串即不发送 CSP。
    /// 2026-09-11 起 script-src 已收敛到实测主机(见 <see cref="DefaultCsp"/> 注释);
    /// 安全审查 M-5(2026-10-07)两条宽项的业务归因固化:
    ///   connect-src https: = HLS 监控流主机动态(台账 video_url,流主机无法枚举、不可配白名单);
    ///   img-src https: = 门户资讯/封面外链图;
    ///   两者维持至 <see cref="ContentSecurityPolicyReportOnly"/> 只上报收集确认无其余域名后,
    ///   再评估能否按来源收敛(收敛进度见 server/docs/多实例部署前置改造与生产检查清单.md §5.3)。
    /// 保留 'unsafe-inline' 的 style(antd 与 CSS-in-JS 运行时注入内联样式);
    /// frame-src 放行联适无人农机平台(大屏"无人农机"tab 整页嵌入其监控页)——
    /// 若平台地址改配到其他主机,这里的白名单要同步调整。
    /// 地图联调若因 CSP 失败,调这里的白名单,不要整体移除 frame-ancestors。
    /// </summary>
    public string ContentSecurityPolicy { get; set; } = DefaultCsp;

    /// <summary>
    /// CSP 收集模式(2026-09-11 CSP 白名单收集):非空时额外下发 Content-Security-Policy-Report-Only。
    /// 浏览器**只上报**"若按该策略执行会被拦"的违规、不真正阻断,因此可在生产上一边保全站可用、
    /// 一边收集候选收紧策略的漏项(控制台/DevTools 可见,也可经 <see cref="CspReportUri"/> 汇总)。
    /// 收集完成后把该值搬到 ContentSecurityPolicy 即完成收紧,本键清空。
    /// </summary>
    public string ContentSecurityPolicyReportOnly { get; set; } = string.Empty;

    /// <summary>违规上报地址(可选):非空时以 report-uri 追加到 Report-Only 策略。</summary>
    public string CspReportUri { get; set; } = string.Empty;

    /// <summary>是否发送 X-Frame-Options(与 CSP frame-ancestors 二选一即可,默认两者都发以兼容旧浏览器)。</summary>
    public bool FrameOptions { get; set; } = true;

    /// <summary>
    /// S-3 防呆:生产部署必须在配置里显式置 true(环境变量 Security__EnforceProductionEnvironment=true)。
    /// 置 true 后若进程环境仍是 Development(如机器残留全局 ASPNETCORE_ENVIRONMENT=Development),
    /// 启动即抛异常——DeveloperExceptionPage 会向任意请求者回传完整堆栈与 SQL,宁可拒绝启动。
    /// </summary>
    public bool EnforceProductionEnvironment { get; set; }

    public const string DefaultCsp =
        "default-src 'self'; " +
        // 'unsafe-eval':腾讯地图 GL JS(1.exp)初始化控件 DOM 时用 new Function 编译模板(实测 SDK 源码内
        // new Function 出现 4 次),缺它会在文档内第一次 new TMap.Map 抛 EvalError —— 表现为"整页刷新地图
        // 无标点、SPA 重挂载又正常"(首次抛错后 SDK 内部改走别的分支,后续实例才成功)。
        // 仅为地图 SDK 保留,勿再放大;若改用不依赖 eval 的 SDK 版本,应把它去掉。
        //
        // 2026-09-11 CSP 白名单收集(审查 M-13 第 1 步):script-src 收敛到实测主机。
        //   - 删除高德(webapi/*.amap.com/a.amap.com)与百度(api.map.baidu.com/*.bdimg.com/*.bdstatic.com):
        //     tmap.ts 只认 provider=tencent(非 tencent 直接抛错),这三家是历史遗留死配置;
        //   - 删除 https://*.qq.com:任意腾讯子域可执行脚本,是供应链面;
        //   - 保留 map.qq.com(SDK 入口,实测 200)+ *.map.qq.com(SDK 会按需从子域加载分包);
        //     注意 CSP 主机通配不含裸域,故两者都要写;
        //   - mapapi.qq.com 为保险项(SDK 源码内出现该主机):Report-Only 收集若无命中即可删除。
        "script-src 'self' 'unsafe-eval' https://map.qq.com https://*.map.qq.com https://mapapi.qq.com; " +
        "style-src 'self' 'unsafe-inline'; " +
        // M-5 归因:img-src https: = 门户资讯/封面外链图(维持至 Report-Only 确认无其余域名)
        "img-src 'self' data: blob: https:; " +
        // R7-3:ws: 与 wss: 并列——SignalR 同源 WebSocket;开发期 http 页面走 ws://,
// 'self' 虽覆盖同源 ws,显式声明消除"同源 ws 是否计入 self"的浏览器差异歧义
        // M-5 归因:connect-src https: = HLS 监控流主机动态(台账 video_url,流主机无法
        // 枚举、不可配白名单;维持至 Report-Only 确认无其余域名后再评估按来源收敛)
        "connect-src 'self' https: ws: wss:; " +
        // media-src 此前缺失,回落到 default-src 'self';hls.js 走 MSE 时以 blob: 播出,
        // 各浏览器对"自建 blob: 是否计入 'self'"存在差异,显式声明消除歧义(相对原状态仅放宽 blob:,无破坏性)
        "media-src 'self' blob:; " +
        "font-src 'self' data:; " +
        "worker-src 'self' blob:; " +
        "frame-src 'self' https://*.allynav.cn; " +
        "frame-ancestors 'self'; " +
        "base-uri 'self'; " +
        "object-src 'none'; " +
        "form-action 'self'";
}

/// <summary>
/// 安全响应头(安全审查原报告第 8 条)。
///
/// 此前管线完全没有:
///   - X-Content-Type-Options: nosniff —— 缺失会放大代理端点的内容注入面;
///   - X-Frame-Options / CSP frame-ancestors —— 管理界面可被第三方 iframe 嵌套(点击劫持);
///   - Referrer-Policy —— 内网地址可能随 Referer 泄露;
///   - CSP —— 没有任何脚本来源约束,是前端 XSS 的最后一道防线缺口。
///
/// frame-ancestors 取 'self' 而非 'none':大屏页有被本系统内嵌展示的合理场景,只挡第三方。
/// 中间件放在管线最前,让静态文件(含 index.html)与 API 一并带上。
/// </summary>
public static class SecurityHeadersExtensions
{
    public static WebApplication UseSecurityHeaders(this WebApplication app)
    {
        // 审查 N-13:改读容器校验后的选项,不再各写一份 Get<T> 快照
        var options = app.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<SecurityHeadersOptions>>().Value;

        app.Use(async (context, next) =>
        {
            var headers = context.Response.Headers;
            headers["X-Content-Type-Options"] = "nosniff";
            headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
            // 安全审查 M-11(2026-09-10):补三道浏览器侧隔离头——
            //  Permissions-Policy:本系统无摄像头/麦克风/定位的前端消费(相机是 RTSP 拉流,不是 getUserMedia),
            //    显式关闭防嵌入方/未来脚本意外启用;
            //  COOP:跨源窗口隔离,防反制标签页(JS 无法跨窗持有 opener 引用);
            //  CORP:子资源只允许同源拉取(本系统无跨源子资源消费)。无 send(非导航请求)头法违规
            headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
            headers["Cross-Origin-Opener-Policy"] = "same-origin";
            headers["Cross-Origin-Resource-Policy"] = "same-origin";

            // 安全审查 M-11(2026-09-10):/api 认证与个人资料类响应不允许中间代理/浏览器缓存
            // (/api/auth/me 含权限码与菜单树)——授权后请求一律 no-store,公开读接口不受影响。
            // 认定必须挂 OnStarting:本中间件位于认证之前,此刻 User 尚未填充
            context.Response.OnStarting(() =>
            {
                if (context.Request.Path.StartsWithSegments("/api")
                    && context.User.Identity?.IsAuthenticated == true
                    && !context.Response.Headers.ContainsKey("Cache-Control"))
                {
                    context.Response.Headers["Cache-Control"] = "no-store";
                }

                return Task.CompletedTask;
            });

            // 安全审查 L1:FrameOptions 选项此前是死配置,中间件从未读取、无条件发送;
            // 这里真正消费它,置 false 即不发送 X-Frame-Options(此时依赖 CSP frame-ancestors)
            if (options.FrameOptions)
            {
                headers["X-Frame-Options"] = "SAMEORIGIN";
            }

            if (!string.IsNullOrWhiteSpace(options.ContentSecurityPolicy))
            {
                headers["Content-Security-Policy"] = options.ContentSecurityPolicy;
            }

            // 2026-09-11 CSP 白名单收集:与强制策略并存,只上报不阻断(见 SecurityHeadersOptions 注释)
            if (!string.IsNullOrWhiteSpace(options.ContentSecurityPolicyReportOnly))
            {
                var reportOnly = options.ContentSecurityPolicyReportOnly.TrimEnd(' ', ';');
                if (!string.IsNullOrWhiteSpace(options.CspReportUri))
                {
                    reportOnly += "; report-uri " + options.CspReportUri.Trim();
                }

                headers["Content-Security-Policy-Report-Only"] = reportOnly;
            }

            await next();
        });

        return app;
    }
}
