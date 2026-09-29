using Microsoft.Extensions.Diagnostics.HealthChecks;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 数据库连通性健康检查(审查 N-15):/api/health 此前恒回 {status:"ok"} 不碰数据库,
/// "应用活着但库挂了"对探针/LB 完全不可见。CanConnectAsync 轻量探测,失败即 Unhealthy(503)。
/// </summary>
public sealed class DatabaseHealthCheck(XsBigDataDbContext db) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        try
        {
            return await db.Database.CanConnectAsync(cancellationToken)
                ? HealthCheckResult.Healthy("数据库连接正常")
                : HealthCheckResult.Unhealthy("数据库无法连接");
        }
        catch (Exception ex)
        {
            return HealthCheckResult.Unhealthy("数据库健康检查异常", ex);
        }
    }
}
