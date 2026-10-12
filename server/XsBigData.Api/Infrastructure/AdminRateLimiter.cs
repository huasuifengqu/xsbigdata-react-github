using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 安全审查 S4(2026-09-12):管理端"写入频次 + 并发"双维度限流。
/// 实现约束:RateLimitingMiddleware 每端点只读取一个 EnableRateLimitingAttribute
/// (EndpointMetadataCollection.GetMetadata 取最后一项,且该 Attribute 语义为"替换既有策略"),
/// 链式两次 RequireRateLimiting 只有最后一个生效——故把固定窗口(60 次/分/用户)与
/// 并发闸(4/用户)合成为单一策略:内部对每个分区键持有一对限位器,租约同时获取、
/// 任一失败即整体拒绝(已获取方释放),组合租约释放时归还两者。目标端点:传感器流水上报、
/// 告警手动评估(单飞锁重负载路径),防单客户端灌水/并发压垮 DB。
/// 分区键取当前用户 id(未认证回落 IP;目标端点本身要求认证,该分支仅兜底)。
/// </summary>
public static class AdminRateLimiter
{
    /// <summary>组合策略名:固定窗口 60 次/分/用户 ∧ 并发 4/用户(不排队,超限即 429)。</summary>
    public const string WriteHeavyPolicyName = "admin-write-heavy";

    /// <summary>
    /// 认证后自助写端点限流档(审查修复 2026-10-07 S-1):固定窗口 10 次/分/用户。
    /// 目标端点:/api/auth/account/2fa/* 四枚 + /api/auth/password——验密/验码类自助写面,
    /// admin-write-heavy 的 60 次/分对在线猜测过松(自助关闭两步验证走密码验证且无失败预算),
    /// 本档把人工节奏(个位数/分)与爆破速率拉开;确认步另有用户级 5 次/15 分钟预算闸
    /// (TwoFactorService)兜底。不复用 WriteHeavyPolicy 的理由:并发闸与组合限位器是
    /// 传感器上报类重负载的形状,验密端点用不上,直接复用等于放开 6 倍速率。
    /// 分区键与 WriteHeavyPolicy 同款(用户 id,未认证回落 IP 仅兜底),按人限不涉 NAT
    /// 同出口误伤,无需配置覆盖。档位注册在 Program.cs(与 setup-tight/auth-login 同段)。
    /// </summary>
    public const string AccountWritePolicyName = "auth-account-write";

    public static IServiceCollection AddAdminRateLimiter(this IServiceCollection services)
    {
        services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            // 429 统一文案 + Retry-After 头(此前拒绝为空体;与 ServiceRegistration/PortalRateLimiter 同款)
            o.OnRejected = RateLimitRejection.OnRejectedAsync;
            o.AddPolicy(WriteHeavyPolicyName, new WriteHeavyPolicy());
        });
        return services;
    }

    /// <summary>按用户分区的组合策略;每键一对限位器由 PartitionedRateLimiter 惰性创建与回收。(internal:单测直连)</summary>
    internal sealed class WriteHeavyPolicy : IRateLimiterPolicy<string>
    {
        public Func<OnRejectedContext, CancellationToken, ValueTask>? OnRejected => null;

        public RateLimitPartition<string> GetPartition(HttpContext httpContext)
        {
            var key = httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? httpContext.Connection.RemoteIpAddress?.ToString()
                ?? "unknown";
            return RateLimitPartition.Get(key, _ => new WriteHeavyRateLimiter());
        }
    }

    /// <summary>组合限位器:固定窗口与并发限位器都获取成功才放行。(internal:单测直连)</summary>
    internal sealed class WriteHeavyRateLimiter : RateLimiter
    {
        private readonly FixedWindowRateLimiter _window = new(new FixedWindowRateLimiterOptions
        {
            PermitLimit = 60,
            Window = TimeSpan.FromMinutes(1),
        });
        private readonly ConcurrencyLimiter _concurrency = new(new ConcurrencyLimiterOptions
        {
            PermitLimit = 4,
            QueueLimit = 0,
        });

        public override TimeSpan? IdleDuration => null; // 组合限位器无单一空闲语义,交由上层策略生命周期管理

        protected override RateLimitLease AttemptAcquireCore(int permitCount)
        {
            var windowLease = _window.AttemptAcquire(permitCount);
            if (!windowLease.IsAcquired)
            {
                return windowLease; // 失败租约携带 RetryAfter 元数据,中间件据此设置 Retry-After 头
            }

            var concurrencyLease = _concurrency.AttemptAcquire(permitCount);
            if (!concurrencyLease.IsAcquired)
            {
                windowLease.Dispose();
                return concurrencyLease;
            }

            return new CombinedLease(windowLease, concurrencyLease);
        }

        protected override async ValueTask<RateLimitLease> AcquireAsyncCore(int permitCount, CancellationToken cancellationToken)
        {
            // 固定窗口从不排队;并发限位器 QueueLimit=0 也不排队——异步路径与同步语义一致
            var windowLease = await _window.AcquireAsync(permitCount, cancellationToken);
            if (!windowLease.IsAcquired)
            {
                return windowLease;
            }

            var concurrencyLease = await _concurrency.AcquireAsync(permitCount, cancellationToken);
            if (!concurrencyLease.IsAcquired)
            {
                windowLease.Dispose();
                return concurrencyLease;
            }

            return new CombinedLease(windowLease, concurrencyLease);
        }

        public override RateLimiterStatistics? GetStatistics() => null; // 组合限位器无聚合统计口径

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _window.Dispose();
                _concurrency.Dispose();
            }
        }

        protected override async ValueTask DisposeAsyncCore()
        {
            await _window.DisposeAsync();
            await _concurrency.DisposeAsync();
        }
    }

    /// <summary>组合租约:释放时归还两个底层租约;元数据透传(已获取态通常无元数据,拒绝态直接用原始失败租约)。</summary>
    private sealed class CombinedLease(RateLimitLease window, RateLimitLease concurrency) : RateLimitLease
    {
        // 组合租约只在两个底层租约都成功时创建;过期语义由底层租约的 ExpiresAfter 元数据承载
        public override bool IsAcquired => window.IsAcquired && concurrency.IsAcquired;

        public override IEnumerable<string> MetadataNames =>
            window.MetadataNames.Concat(concurrency.MetadataNames).Distinct();

        public override bool TryGetMetadata(string metadataName, out object? metadata) =>
            window.TryGetMetadata(metadataName, out metadata)
            || concurrency.TryGetMetadata(metadataName, out metadata);

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                concurrency.Dispose();
                window.Dispose();
            }
        }
    }
}
