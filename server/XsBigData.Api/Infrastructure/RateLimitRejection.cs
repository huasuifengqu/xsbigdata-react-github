using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 限流 429 的统一响应体(此前三处限流只设 RejectionStatusCode、拒绝时空体,前端只能拿到
/// 无提示的"请求失败"):以 <see cref="RateLimiterOptions.OnRejected"/> 补写统一信封
/// (<see cref="ApiResult.Fail"/>,与 <see cref="PasswordDerivationGate.RejectAsync"/> 同形态——
/// 前端 http 层按既有信封分支提示,不必知道挡下的是哪一道闸门)。
///
/// Retry-After 语义:框架中间件不自动回填该头,失败租约携带的
/// <see cref="MetadataName.RetryAfter"/> 元数据由本回调读出后写为秒数头——
/// 门户/管理端各固定窗口档的"稍后再试"自此有了具体时刻,无元数据时静默省略。
/// </summary>
public static class RateLimitRejection
{
    /// <summary>限流 429 的统一文案:与口令派生闸的「服务正忙」分档——限流挡下的是
    /// 请求频率超标的调用方,提示其放慢节奏;派生闸挡下的多是排队拥挤,语义相反,见
    /// PasswordDerivationGate.BusyMessage 处注释。</summary>
    public const string ThrottledMessage = "操作过于频繁,请稍后重试";

    /// <summary>三处限流注册(ServiceRegistration 的 auth 档、Portal/Admin RateLimiter)共用的拒绝回调。</summary>
    public static async ValueTask OnRejectedAsync(OnRejectedContext context, CancellationToken cancellationToken)
    {
        // 失败租约若带 RetryAfter 元数据(FixedWindowRateLimiter 拒绝时携带),折算秒写头
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
        {
            context.HttpContext.Response.Headers.RetryAfter =
                ((int)retryAfter.TotalSeconds).ToString(CultureInfo.InvariantCulture);
        }

        await context.HttpContext.Response.WriteAsJsonAsync(ApiResult.Fail(ThrottledMessage), cancellationToken);
    }
}
