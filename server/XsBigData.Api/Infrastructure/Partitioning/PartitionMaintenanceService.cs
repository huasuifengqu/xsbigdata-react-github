using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure.Partitioning;

/// <summary>
/// 分区维护巡检:每小时比对各分区表「期望分区集合 vs pg_inherits 实际」,
/// 缺失的未来/当月分区补建(CREATE … PARTITION OF,仅 SHARE UPDATE EXCLUSIVE 锁不阻塞读写),
/// 超保留期的分区 DETACH CONCURRENTLY 归档。幂等状态检查而非按日期触发——服务重启/宕机后下一轮自动补齐。
/// DETACH 后不 DROP:分区保留为同名普通表,历史数据可回查/可 ATTACH 回来,人工归档后再清理。
/// 技术债清单 3.5(A-16 剩余):月边界基准由注入的 TimeProvider 提供(北京时间口径),
/// 单测可注入固定时钟确定性覆盖跨月判定。
/// </summary>
public sealed class PartitionMaintenanceService(
    IServiceScopeFactory scopeFactory,
    IOptions<PartitioningOptions> options,
    ILogger<PartitionMaintenanceService> logger,
    TimeProvider timeProvider) : BackgroundService
{
    /// <summary>DDL 标识符无法参数化:配置的表名必须过此白名单;分区名由本服务按规约生成,同样安全。</summary>
    private static readonly Regex TableNameRegex = new("^[a-z_][a-z0-9_]*$", RegexOptions.Compiled);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.Enabled)
        {
            logger.LogInformation("分区维护已禁用(Partitioning:Enabled=false),服务空转");
            return;
        }

        // 启动即先跑一轮:首次部署/停机跨月的缺失分区在这里补齐,不等第一个检查间隔
        await RunOnceAsync(stoppingToken);

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(options.Value.CheckIntervalMinutes));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                await RunOnceAsync(stoppingToken);
            }
        }
        catch (OperationCanceledException)
        {
            // 停机取消,正常退出
        }
    }

    private async Task RunOnceAsync(CancellationToken ct)
    {
        try
        {
            // DbContext 为 Scoped,后台服务内必须自建 scope 取用
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();

            foreach (var table in options.Value.Tables)
            {
                // 每张表独立捕获:单表失败不影响其它表,下一轮幂等重试
                try
                {
                    await MaintainAsync(db, table, ct);
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    logger.LogError(ex, "分区表 {Table} 巡检失败,下一轮重试", table.TableName);
                }
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // 停机取消
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "分区维护巡检轮执行失败");
        }
    }

    /// <summary>补建缺失月份，或把仍有数据的同名归档表挂回父表。返回新增挂接数。</summary>
    public async Task<int> EnsureMonthsAsync(
        IReadOnlyCollection<string> tableNames, DateTime fromMonth, DateTime toMonth, CancellationToken ct)
    {
        var allowed = options.Value.Tables.Select(t => t.TableName).ToHashSet(StringComparer.Ordinal);
        var tables = tableNames.Distinct(StringComparer.Ordinal).ToArray();
        var start = new DateTime(fromMonth.Year, fromMonth.Month, 1);
        var end = new DateTime(toMonth.Year, toMonth.Month, 1);
        if (end < start || end == new DateTime(9999, 12, 1))
        {
            throw new ArgumentException("月份范围非法");
        }

        foreach (var tableName in tables)
        {
            if (tableName is null || !allowed.Contains(tableName) || !TableNameRegex.IsMatch(tableName))
            {
                throw new ArgumentException($"分区表未纳管或标识符非法:{tableName}");
            }
        }

        var created = 0;
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        foreach (var tableName in tables)
        {
            var parent = $"public.{tableName}";
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            // 同一父表的创建、挂接和归档在检查前就互斥，避免两次请求都报告创建。
            var lockSql = $"LOCK TABLE ONLY {parent} IN ACCESS EXCLUSIVE MODE";
            await db.Database.ExecuteSqlRawAsync(lockSql, Array.Empty<object>(), ct);

            for (var month = start; month <= end; month = month.AddMonths(1))
            {
                var partition = $"public.{Contracts.PartitionNaming.Month(tableName, month)}";
                var attached = await db.Database.SqlQuery<bool>($"""
                    SELECT EXISTS (
                        SELECT FROM pg_inherits
                        WHERE inhparent = to_regclass({parent}) AND inhrelid = to_regclass({partition})
                          AND NOT inhdetachpending
                    ) AS "Value"
                    """).SingleAsync(ct);
                if (attached)
                {
                    continue;
                }

                var exists = await db.Database.SqlQuery<bool>($"""
                    SELECT (to_regclass({partition}) IS NOT NULL) AS "Value"
                    """).SingleAsync(ct);
                if (exists)
                {
                    // LIKE INCLUDING IDENTITY 建出的独立表有自己的序列；挂接后由父表提供标识值。
                    var identities = await db.Database.SqlQuery<string>($"""
                        SELECT quote_ident(child.attname) AS "Value"
                        FROM pg_attribute child
                        JOIN pg_attribute parent ON parent.attrelid = to_regclass({parent})
                                                 AND parent.attname = child.attname
                        WHERE child.attrelid = to_regclass({partition})
                          AND child.attidentity <> '' AND parent.attidentity <> ''
                        """).ToListAsync(ct);
                    foreach (var column in identities)
                    {
                        var dropIdentity = $"ALTER TABLE {partition} ALTER COLUMN {column} DROP IDENTITY";
                        await db.Database.ExecuteSqlRawAsync(dropIdentity, Array.Empty<object>(), ct);
                    }
                }

                var bounds = FormattableString.Invariant(
                    $"FOR VALUES FROM ('{month:yyyy-MM-dd}') TO ('{month.AddMonths(1):yyyy-MM-dd}')");
                var sql = exists
                    ? $"ALTER TABLE {parent} ATTACH PARTITION {partition} {bounds}"
                    : $"CREATE TABLE {partition} PARTITION OF {parent} {bounds}";
                await db.Database.ExecuteSqlRawAsync(sql, Array.Empty<object>(), ct);
                created++;
            }

            await tx.CommitAsync(ct);
        }

        return created;
    }

    internal async Task MaintainAsync(XsBigDataDbContext db, PartitionTableOptions table, CancellationToken ct)
    {
        if (!TableNameRegex.IsMatch(table.TableName))
        {
            logger.LogError("分区表名 {Table} 不符合白名单 ^[a-z_][a-z0-9_]*$,跳过纳管", table.TableName);
            return;
        }

        var existingPartitions = await db.Database.SqlQuery<string>($"""
            SELECT c.relname AS "Value"
            FROM pg_inherits i
            JOIN pg_class c ON c.oid = i.inhrelid
            WHERE i.inhparent = to_regclass({table.TableName})
            """).ToListAsync(ct);
        var existing = existingPartitions.ToHashSet();

        var now = Infrastructure.BeijingTimeProvider.BeijingNow(timeProvider);
        var expected = ExpectedMonths(now, options.Value.CreateAheadMonths);

        // 1) 预建:当月 ~ 当月+CreateAheadMonths,缺失即补(幂等)
        foreach (var start in expected)
        {
            var partitionName = Contracts.PartitionNaming.Month(table.TableName, start);
            if (existing.Contains(partitionName))
            {
                continue;
            }

            // 拼接前已过表名白名单、分区名/日期由本服务生成,无注入面
            // 审查 N-20(2026-09-09):FormattableString.Invariant 单次构建(原 4 次 Concat 3 个中间串)
            // 边界日期必须带单引号:未引值的 2026-12-01 会被 PG 当作整数运算(2026-12-01=2013),
            // 分区列是 timestamp 时报 42804,未来分区恒建不出(冷启动实证 2026-11-02)
            var createSql = FormattableString.Invariant($"CREATE TABLE {partitionName} PARTITION OF {table.TableName} FOR VALUES FROM ('{start:yyyy-MM-dd}') TO ('{start.AddMonths(1):yyyy-MM-dd}')");
            try
            {
                await db.Database.ExecuteSqlRawAsync(createSql, ct);
                logger.LogInformation("已创建分区 {Partition}", partitionName);
            }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.DuplicateTable)
            {
                // 同名独立表残留(通常是 DETACH 归档后未清理的历史表),跳过以免巡检循环反复报错
                logger.LogWarning("分区 {Partition} 已存在同名关系,跳过创建", partitionName);
            }
        }

        // 2) 归档:上界早于「当月起点-RetainMonths」的分区 DETACH(负数保留月数视为不归档)
        if (table.RetainMonths < 0)
        {
            return;
        }

        var monthStart = new DateTime(now.Year, now.Month, 1);
        var archiveCutoff = monthStart.AddMonths(-table.RetainMonths);
        foreach (var partitionName in existing)
        {
            var upperBound = ParseUpperBound(partitionName, table.TableName);
            if (upperBound is null || upperBound > archiveCutoff)
            {
                continue;
            }

            // CONCURRENTLY 不能在事务块内执行:必须单语句、单次调用。EF 不为单条命令开事务,
            // 但绝不可与其它语句拼接(Npgsql 把同一命令内多语句当隐式事务块),也不可包进 BeginTransaction。
            // CONCURRENTLY 分两阶段、可能因等待并发事务而失败,失败记日志——状态检查幂等,下一轮自动重试。
            var detachSql = FormattableString.Invariant($"ALTER TABLE {table.TableName} DETACH PARTITION {partitionName} CONCURRENTLY");
            try
            {
                await db.Database.ExecuteSqlRawAsync(detachSql, ct);
                logger.LogInformation("已归档分区 {Partition}(DETACH CONCURRENTLY,保留为普通表)", partitionName);
            }
            catch (PostgresException ex)
            {
                logger.LogWarning(ex, "分区 {Partition} DETACH CONCURRENTLY 失败,下一轮巡检重试", partitionName);
            }
        }
    }

    /// <summary>
    /// 期望分区集合 = 当月起点 ~ 当月+CreateAheadMonths(纯函数:now 由注入的 TimeProvider
    /// 按北京墙钟提供,单测注入固定时钟即可覆盖跨月边界判定)。
    /// </summary>
    internal static IReadOnlyList<DateTime> ExpectedMonths(DateTime beijingNow, int createAheadMonths)
    {
        var monthStart = new DateTime(beijingNow.Year, beijingNow.Month, 1);
        return [.. Enumerable.Range(0, createAheadMonths + 1).Select(monthStart.AddMonths)];
    }

    /// <summary>从分区名解析月上界(下一个月的 1 号);不匹配命名规约的分区返回 null(跳过归档)。</summary>
    private static DateTime? ParseUpperBound(string partitionName, string tableName)
    {
        var suffix = partitionName.Length > tableName.Length + 1 ? partitionName[(tableName.Length + 1)..] : "";
        if (!DateTime.TryParseExact(suffix, "yyyy_MM", CultureInfo.InvariantCulture, DateTimeStyles.None, out var month))
        {
            return null;
        }

        return month.AddMonths(1);
    }
}
