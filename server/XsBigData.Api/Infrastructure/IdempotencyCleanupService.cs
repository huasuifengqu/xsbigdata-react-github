using Microsoft.EntityFrameworkCore;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 幂等键去重表的后台清理:分批删除过期行(占位短 TTL 与完成快照去重窗见
/// <see cref="IdempotencyService.ClaimTtl"/> 与 <see cref="IdempotencyService.RecordTtl"/>)。
/// 表数据可重建,堆积一段时间的过期行无害,6h 一跑即够;契约生成模式下随其它后台服务一并短路
/// (Program.cs 统一收口)。
/// </summary>
public sealed class IdempotencyCleanupService(
    IServiceScopeFactory scopeFactory,
    ILogger<IdempotencyCleanupService> logger) : BackgroundService
{
    /// <summary>
    /// 审查修复 2026-10-07 P-10:单批删除行数上限(5000 行)。
    /// 口径:每批 OrderBy(Id) + Take(DeleteBatchSize) 后 ExecuteDelete,循环删至影响行数为 0——
    /// 一次性全量删除在百万级过期行时是长事务(锁持有时间与 WAL 峰值失控),分批化整为零。
    /// </summary>
    internal const int DeleteBatchSize = 5_000;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(6));
        try
        {
            while (true)
            {
                // 启动即先跑一轮,不等第一个间隔(与 AlertEvaluation/PartitionMaintenance 同骨架)
                await CleanupOnceAsync(stoppingToken);
                if (!await timer.WaitForNextTickAsync(stoppingToken))
                {
                    break;
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // 审查修复 2026-10-07 Q-2:停机取消,正常退出(原 Task.Delay 在捕获圈外,停机抛未捕获 OCE)
        }
    }

    private async Task CleanupOnceAsync(CancellationToken ct)
    {
        try
        {
            // DbContext 为 Scoped,后台服务内必须自建 scope 取用
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<Data.XsBigDataDbContext>();
            var cutoff = BeijingClock.Now;
            var totalRemoved = 0;
            int removed;
            do
            {
                // 审查修复 2026-10-07 P-10:按 Id 序分批删,每批至多 DeleteBatchSize 行,删至影响行数为 0
                removed = await db.IdempotencyRecords
                    .Where(r => r.ExpiresAt < cutoff)
                    .OrderBy(r => r.Id)
                    .Take(DeleteBatchSize)
                    .ExecuteDeleteAsync(ct);
                totalRemoved += removed;
            }
            while (removed == DeleteBatchSize);

            if (totalRemoved > 0)
            {
                logger.LogInformation("幂等键清理:删除过期记录 {Count} 条", totalRemoved);
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            // 清理失败不致命(表可重建),下个周期再试
            logger.LogWarning(ex, "幂等键清理失败,等待下个周期");
        }
    }
}
