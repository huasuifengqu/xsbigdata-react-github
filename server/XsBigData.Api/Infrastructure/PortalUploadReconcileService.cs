using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 门户上传对账(审查修复 2026-12-10 P2-2):上传改为"原子预留 → 暂存 → 发布 → 确认登记"四段后,
/// 进程在任意两段之间崩溃会留下两类残留——① 状态停在 Reserved 的预留行(占着配额但文件未确认);
/// ② 暂存区里没有对应预留行的孤儿文件。本服务按超时回收,让配额与磁盘最终收敛。
/// 正常路径不依赖本服务(上传失败时端点自行回滚),它只兜"进程没机会回滚"的情况。
/// </summary>
public sealed class PortalUploadReconcileService(
    IServiceScopeFactory scopeFactory,
    IOptions<PortalUploadReconcileOptions> options,
    ILogger<PortalUploadReconcileService> logger) : BackgroundService
{
    /// <summary>单轮扫描的预留行上限(避免一次扫全表;积压时分轮收敛)。</summary>
    internal const int ScanBatchSize = 500;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(options.Value.Interval);
        try
        {
            while (true)
            {
                // 启动即先跑一轮,不等第一个间隔(与 IdempotencyCleanupService 同骨架)
                try
                {
                    await ReconcileOnceAsync(stoppingToken);
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogError(ex, "门户上传对账失败，下一周期重试");
                }
                if (!await timer.WaitForNextTickAsync(stoppingToken))
                {
                    break;
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // 停机取消,正常退出
        }
    }

    /// <summary>跑一轮对账,返回回收的预留行数与孤儿文件数(供测试断言)。</summary>
    internal async Task<(int Rows, int Files)> ReconcileOnceAsync(CancellationToken ct)
    {
        var opt = options.Value;
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var config = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        var env = scope.ServiceProvider.GetRequiredService<IWebHostEnvironment>();

        var root = PortalFilesPath.ResolveRoot(config[PortalFilesPath.ConfigKey], env.ContentRootPath);
        var stagingRoot = PortalFilesPath.ResolveStagingRoot(root);
        var cutoff = BeijingClock.Now - opt.ReservationTimeout;

        // ① 超时预留行:删行(释放配额)并清掉它可能已发布的正式文件
        var staleIds = await db.PortalDocFiles.AsNoTracking()
            .Where(f => f.State == PortalDocFileState.Reserved && f.CreateTime < cutoff)
            .OrderBy(f => f.Id)
            .Take(ScanBatchSize)
            .Select(f => f.Id)
            .ToListAsync(ct);

        var reclaimedRows = 0;
        foreach (var id in staleIds)
        {
            try
            {
                if (await PortalUploadReservation.DiscardAsync(db, id, root, ct))
                {
                    reclaimedRows++;
                }
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
            {
                logger.LogWarning(ex, "门户上传对账未能清理预留 {ReservationId}，保留记录以便重试", id);
            }
        }

        // ② 暂存区孤儿:文件在但没有对应的预留行(预留行已回滚/已超时删除,文件没删干净)
        var reclaimedFiles = 0;
        if (Directory.Exists(stagingRoot))
        {
            var liveTempNames = await db.PortalDocFiles.AsNoTracking()
                .Where(f => f.State == PortalDocFileState.Reserved && f.TempPath != null)
                .Select(f => f.TempPath!)
                .ToListAsync(ct);
            var live = liveTempNames.ToHashSet(StringComparer.Ordinal);
            var orphanCutoffUtc = DateTime.UtcNow - opt.OrphanGrace;

            foreach (var path in Directory.EnumerateFiles(stagingRoot))
            {
                var name = Path.GetFileName(path);
                if (live.Contains(name))
                {
                    continue;
                }

                // 只回收超过宽限期的文件:刚写入的暂存文件可能对应尚未提交的预留行
                if (File.GetLastWriteTimeUtc(path) > orphanCutoffUtc)
                {
                    continue;
                }

                try
                {
                    PortalUploadReservation.DeleteIfPresent(path);
                    reclaimedFiles++;
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    logger.LogWarning(ex, "门户上传对账删除暂存文件失败:{Path}", path);
                }
            }
        }

        if (reclaimedRows > 0 || reclaimedFiles > 0)
        {
            logger.LogInformation(
                "门户上传对账:回收超时预留行 {Rows} 条、暂存孤儿文件 {Files} 个", reclaimedRows, reclaimedFiles);
        }

        return (reclaimedRows, reclaimedFiles);
    }

}

/// <summary>门户上传对账配置(节名 PortalUploadReconcile)。</summary>
public sealed class PortalUploadReconcileOptions
{
    public const string SectionName = "PortalUploadReconcile";

    /// <summary>对账周期。残留属异常态,不需要高频;默认 10 分钟一轮。</summary>
    public TimeSpan Interval { get; set; } = TimeSpan.FromMinutes(10);

    /// <summary>预留行超时阈值:超过此时长仍停在 Reserved 即判定为崩溃遗留并回收。</summary>
    public TimeSpan ReservationTimeout { get; set; } = TimeSpan.FromMinutes(30);

    /// <summary>暂存孤儿宽限期:最后写入时间在此之内的暂存文件不回收(可能对应提交中的预留行)。</summary>
    public TimeSpan OrphanGrace { get; set; } = TimeSpan.FromMinutes(30);
}
