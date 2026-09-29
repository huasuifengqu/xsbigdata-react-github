using Microsoft.EntityFrameworkCore;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 幂等键去重表的后台清理:逐批删除过期行(占位短 TTL 与完成快照去重窗见
/// <see cref="IdempotencyService.ClaimTtl"/> 与 <see cref="IdempotencyService.RecordTtl"/>)。
/// 表数据可重建,堆积一段时间的过期行无害,6h 一跑即够;契约生成模式下随其它后台服务一并短路
/// (Program.cs 统一收口)。
/// </summary>
public class IdempotencyCleanupService(IServiceProvider services, ILogger<IdempotencyCleanupService> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<Data.XsBigDataDbContext>();
                var cutoff = BeijingClock.Now;
                var removed = await db.IdempotencyRecords
                    .Where(r => r.ExpiresAt < cutoff)
                    .ExecuteDeleteAsync(stoppingToken);
                if (removed > 0)
                    logger.LogInformation("幂等键清理:删除过期记录 {Count} 条", removed);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                // 清理失败不致命(表可重建),下个周期再试
                logger.LogWarning(ex, "幂等键清理失败,等待下个周期");
            }
            await Task.Delay(TimeSpan.FromHours(6), stoppingToken);
        }
    }
}
