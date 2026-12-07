using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户接口限流(方案 §三-3 公网安全基线):按客户端 IP 固定窗口,防爬虫刷量与轰炸。
/// 分区键取 RemoteIpAddress(ForwardedHeaders 中间件已先行解析,反代后拿到的是真实客户端 IP),
/// 经 RemoteIpKeys 归一化——IPv6 取 /64 前缀,防伪造海量后缀地址把限流桶撑爆(审查 2026-09-28)。
/// 2026-09-28(B2):匿名认证面与认证后操作拆桶——此前共用 10 次/分/IP 单桶,NAT 出口下
/// 几个正常用户即可把同 IP 其他人的登录/验证码挤成 429。
/// </summary>
public static class PortalRateLimiter
{
    /// <summary>
    /// 各档 permit 的配置覆盖键(RateLimiting:Portal*PermitLimit)。默认值即下方语义档;
    /// 可经配置调档的场景:NAT 大出口对内网正常用户误伤、集成测试对 TestServer 同 IP
    /// 高密度打点——prod 默认不变,覆盖走配置而非改码。
    /// </summary>
    public const string AuthPermitLimitKey = "RateLimiting:PortalAuthPermitLimit";

    /// <summary>公开读(栏目/文章/统计):120 次/分/IP。</summary>
    public const string PolicyName = "portal-read";

    /// <summary>匿名认证面(验证码/注册/登录/登出/会话引导):10 次/分/IP,叠加验证码一次性消费双重闸。</summary>
    public const string AuthPolicyName = "portal-auth";

    /// <summary>认证后操作(我的留言/供需/申报/上传/资料):30 次/分/IP,与匿名认证面分桶互不挤占。</summary>
    public const string WritePolicyName = "portal-write";

    public static IServiceCollection AddPortalRateLimiter(this IServiceCollection services, IConfiguration? configuration = null)
    {
        var authPermit = configuration?.GetValue<int?>(AuthPermitLimitKey) ?? 10;
        var writePermit = configuration?.GetValue("RateLimiting:PortalWritePermitLimit", 30) ?? 30;
        services.AddRateLimiter(o =>
        {
            // 超限回 429(默认 503;429 才是语义正确的"稍后再试")
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            // 429 统一文案 + Retry-After 头(此前拒绝为空体;与 ServiceRegistration/AdminRateLimiter 同款)
            o.OnRejected = RateLimitRejection.OnRejectedAsync;
            o.AddPolicy(PolicyName, ctx => RateLimitPartition.GetFixedWindowLimiter(
                RemoteIpKeys.PartitionKey(ctx.Connection.RemoteIpAddress),
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 120,
                    Window = TimeSpan.FromMinutes(1),
                }));
            o.AddPolicy(AuthPolicyName, ctx => RateLimitPartition.GetFixedWindowLimiter(
                RemoteIpKeys.PartitionKey(ctx.Connection.RemoteIpAddress),
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = authPermit,
                    Window = TimeSpan.FromMinutes(1),
                }));
            o.AddPolicy(WritePolicyName, ctx => RateLimitPartition.GetFixedWindowLimiter(
                RemoteIpKeys.PartitionKey(ctx.Connection.RemoteIpAddress),
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = writePermit,
                    Window = TimeSpan.FromMinutes(1),
                }));
        });
        return services;
    }
}
