using System.Globalization;
using System.Threading;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 口令派生(Argon2id 哈希/验证)的全局并发闸门。
///
/// 为什么按 IP 的限流不够:固定窗口管的是「某个来源多长时间内能发多少次」,而内存困难型哈希的
/// 峰值内存由「同时在算的请求数」决定,与来源无关。来源足够多时(办公网 NAT 后的整栋楼、
/// 被控终端池),每个来源都在自己额度内、总量却可以无界——不封顶的并发就是不封顶的内存。
/// 后果也不同于 CPU 打满时的「变慢」:内存耗尽是进程被 OOM 带走,全站掉线。
/// 单次派生峰值 64MiB,并发 4 ≈ 峰值 +256MiB(部署档按此留余量)。
///
/// 闸门只数「正在派生的请求」,因此必须挂在会跑口令运算的端点上,清单见 <see cref="IsDerivationRequest"/>。
/// 漏项不会报错,只是那个端点不受保护——新增产/验口令的端点时同步改这里。
/// </summary>
public static class PasswordDerivationGate
{
    /// <summary>排队等待上限(秒):同时是回给客户端的 <c>Retry-After</c>——等满这么久仍没位子,
    /// 再早重试也只是重新排一遍</summary>
    internal const int QueueTimeoutSeconds = 5;

    /// <summary>容量拒绝的提示语:与限流 429 的「操作过于频繁」(RateLimitRejection.ThrottledMessage)
    /// 分档。被这道闸门挡下的人没做错任何事,是服务端在同一时刻排满了口令派生——
    /// 把话说反会引导用户去放慢一个本来就合规的节奏</summary>
    internal const string BusyMessage = "服务正忙,请稍后重试";

    /// <summary>排队等待上限:等到位子再算,吸收「上班后大家一起登录」这类瞬时碰撞;
    /// 超过即回 429(等待者本身不占工作集,故队列可以远长于并发额度)</summary>
    private static readonly TimeSpan QueueTimeout = TimeSpan.FromSeconds(QueueTimeoutSeconds);

    /// <summary>
    /// 会执行口令派生的请求清单(只按方法+路径判定,不做端点解析)。管理端与门户的
    /// 登录/注册/改密/初始化/关二步验密/管理员重置口令全在派生面上;ALTCHA 挑战签发、
    /// 二步验证收码等不跑 KDF 的端点不在列——排进内存闸门只会把廉价请求挡在昂贵请求后面。
    /// </summary>
    internal static bool IsDerivationRequest(HttpRequest request)
    {
        if (HttpMethods.IsPut(request.Method))
        {
            // 管理员重置成员口令:PUT /api/users/{id:int}/password(带段判定,尾斜杠已归一)
            var putPath = WithoutTrailingSlash(request.Path);
            return putPath.StartsWithSegments("/api/users", StringComparison.OrdinalIgnoreCase)
                && putPath.Value?.EndsWith("/password", StringComparison.OrdinalIgnoreCase) == true;
        }

        if (!HttpMethods.IsPost(request.Method))
        {
            return false;
        }

        var path = WithoutTrailingSlash(request.Path);
        return path.Equals("/api/auth/login", StringComparison.OrdinalIgnoreCase)
            || path.Equals("/api/auth/password", StringComparison.OrdinalIgnoreCase)
            || path.Equals("/api/auth/setup", StringComparison.OrdinalIgnoreCase)
            || path.Equals("/api/auth/account/2fa/disable", StringComparison.OrdinalIgnoreCase)
            || path.Equals("/api/portal/auth/login", StringComparison.OrdinalIgnoreCase)
            || path.Equals("/api/portal/auth/register", StringComparison.OrdinalIgnoreCase)
            || path.Equals("/api/portal/auth/password", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>去掉路径末尾的 <c>/</c> 后再比对。路由对尾斜杠不敏感(<c>POST /api/auth/login/</c>
    /// 照样命中登录端点、照样烧一次 Argon2id),而这里是逐字比较——不归一就等于给每个受保护端点
    /// 留了一条「加个尾斜杠即不占额度」的旁路。只归一尾部分隔符:既不放宽成前缀匹配(那会把
    /// /api/auth/setup-state 一类兄弟端点误吞进闸门),也不改大小写(大小写不敏感由后续比较负责)</summary>
    private static PathString WithoutTrailingSlash(PathString path)
    {
        var value = path.Value ?? string.Empty;
        var trimmed = value.TrimEnd('/');
        return trimmed.Length == value.Length ? path : new PathString(trimmed);
    }

    /// <param name="app">扩展宿主(本闸门挂在它的请求管线上)</param>
    /// <param name="concurrency">同时在算的派生请求数上限。内存困难型哈希的工作集按并发线性叠加,
    /// 这个数就是峰值内存预算:按「并发 × 64MiB」给容器/虚机留余量,调大之前看内存不看 CPU</param>
    /// <param name="maxInFlight">挂在本闸门上的请求总数上限(含正在算与排队中的),超出立即回 429,
    /// 不给攻击者用连接占位的机会</param>
    public static WebApplication UsePasswordDerivationGate(
        this WebApplication app, int concurrency, int maxInFlight)
    {
        var gate = new SemaphoreSlim(concurrency, concurrency);
        var inFlight = 0;

        app.Use(async (http, next) =>
        {
            if (!IsDerivationRequest(http.Request))
            {
                await next(http);
                return;
            }

            if (Interlocked.Increment(ref inFlight) > maxInFlight)
            {
                Interlocked.Decrement(ref inFlight);
                await RejectAsync(http);
                return;
            }

            try
            {
                bool acquired;
                try
                {
                    acquired = await gate.WaitAsync(QueueTimeout, http.RequestAborted);
                }
                catch (OperationCanceledException)
                {
                    return; // 客户端已断开,无响应可写
                }

                if (!acquired)
                {
                    await RejectAsync(http);
                    return;
                }

                try
                {
                    await next(http);
                }
                finally
                {
                    gate.Release();
                }
            }
            finally
            {
                Interlocked.Decrement(ref inFlight);
            }
        });

        return app;
    }

    /// <summary>拒绝口径:429 + <c>Retry-After</c> 头 + 本仓统一信封(ApiResult.Fail,
    /// camelCase JSON,WriteAsJsonAsync 走端点同款 HttpJsonOptions)——前端按既有信封分支提示,
    /// 不必知道挡下的是哪一道闸门</summary>
    internal static Task RejectAsync(HttpContext http)
    {
        http.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        http.Response.Headers.RetryAfter = QueueTimeoutSeconds.ToString(CultureInfo.InvariantCulture);
        return http.Response.WriteAsJsonAsync(ApiResult.Fail(BusyMessage));
    }
}
