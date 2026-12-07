using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure.Partitioning;

/// <summary>生产 API 只提交持久请求，分区 DDL 由独立维护任务执行。</summary>
public sealed class PartitionMaintenanceQueue(
    IServiceScopeFactory scopeFactory,
    PartitionMaintenanceService partitions,
    IOptions<PartitioningOptions> options,
    TimeProvider clock,
    ILogger<PartitionMaintenanceQueue> logger)
{
    private const int BatchSize = 50;

    public async Task<bool> RequestAsync(
        IReadOnlyCollection<string> names, DateTime from, DateTime to, CancellationToken ct)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var missing = await FindMissingAsync(db, names, from, to, ct);
        if (missing.Count == 0)
            return true;

        var tables = missing.Select(r => r.TableName).ToArray();
        var months = missing.Select(r => r.Month).ToArray();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO partition_maintenance_requests (table_name, month)
            SELECT * FROM unnest({tables}::text[], {months}::date[])
            ON CONFLICT (table_name, month) DO UPDATE
                SET completed_at = NULL, next_attempt_at = now()
            WHERE partition_maintenance_requests.completed_at IS NOT NULL
            """, ct);
        return false;
    }

    internal async Task VerifyCurrentAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var now = BeijingTimeProvider.BeijingNow(clock);
        var missing = await FindMissingAsync(db, TableNames(), now, now, ct);
        if (missing.Count > 0)
            throw new InvalidOperationException("当月分区未就绪，请运行 --database-maintenance=partitions：" +
                string.Join(", ", missing.Select(r => Contracts.PartitionNaming.Month(r.TableName, r.Month.ToDateTime(TimeOnly.MinValue)))));
    }

    internal async Task PrepareUpcomingAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var now = BeijingTimeProvider.BeijingNow(clock);
        var ahead = options.Value.Enabled ? options.Value.CreateAheadMonths : 0;
        var end = PartitionMaintenanceService.ExpectedMonths(now, ahead)[^1];
        var tables = TableNames();
        await partitions.CompletePendingDetachesAsync(db, tables, now, ct);
        foreach (var request in await FindMissingAsync(db, tables, now, end, ct))
        {
            var month = request.Month.ToDateTime(TimeOnly.MinValue);
            await partitions.EnsureMonthsAsync([request.TableName], month, month, ct);
        }
    }

    internal async Task RunOnceAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        await PrepareUpcomingAsync(db, ct);

        var requests = await db.Database.SqlQuery<PartitionRequest>($"""
            SELECT table_name, month FROM partition_maintenance_requests
            WHERE completed_at IS NULL AND next_attempt_at <= now()
            ORDER BY next_attempt_at, table_name, month LIMIT {BatchSize}
            """).ToListAsync(ct);

        var failures = 0;
        foreach (var request in requests)
        {
            try
            {
                var month = request.Month.ToDateTime(TimeOnly.MinValue);
                await partitions.EnsureMonthsAsync([request.TableName], month, month, ct);
                await db.Database.ExecuteSqlAsync($"""
                    UPDATE partition_maintenance_requests SET completed_at = now()
                    WHERE table_name = {request.TableName} AND month = {request.Month} AND completed_at IS NULL
                    """, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                failures++;
                logger.LogError(ex, "分区请求未完成 {Table} {Month}，保留等待重试", request.TableName, request.Month);
                await db.Database.ExecuteSqlAsync($"""
                    UPDATE partition_maintenance_requests SET next_attempt_at = now() + interval '5 minutes'
                    WHERE table_name = {request.TableName} AND month = {request.Month} AND completed_at IS NULL
                    """, ct);
            }
        }

        if (options.Value.Enabled)
        {
            foreach (var table in options.Value.Tables)
                await partitions.MaintainAsync(db, table, ct, strict: true);
        }

        await db.Database.ExecuteSqlAsync($"""
            DELETE FROM partition_maintenance_requests WHERE completed_at < now() - interval '1 day'
            """, ct);
        if (failures > 0)
            throw new InvalidOperationException($"{failures} 项分区请求未完成，已保留等待重试");
    }

    private string[] TableNames() => options.Value.Tables.Select(t => t.TableName).ToArray();

    private async Task<List<PartitionRequest>> FindMissingAsync(
        XsBigDataDbContext db, IReadOnlyCollection<string> names, DateTime from, DateTime to, CancellationToken ct)
    {
        var (tables, start, end) = partitions.ValidateMonths(names, from, to);
        var missing = new List<PartitionRequest>();
        foreach (var table in tables)
        {
            var parent = "public." + table;
            var attached = (await db.Database.SqlQuery<string>($"""
                SELECT c.relname AS "Value"
                FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
                WHERE i.inhparent = to_regclass({parent}) AND NOT i.inhdetachpending
                """).ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);
            for (var month = start; month <= end; month = month.AddMonths(1))
            {
                if (!attached.Contains(Contracts.PartitionNaming.Month(table, month)))
                    missing.Add(new PartitionRequest(table, DateOnly.FromDateTime(month)));
            }
        }
        return missing;
    }

    private sealed record PartitionRequest(string TableName, DateOnly Month);
}
