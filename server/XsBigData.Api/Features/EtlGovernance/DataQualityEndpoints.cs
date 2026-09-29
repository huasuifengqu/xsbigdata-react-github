using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.EtlGovernance;

/// <summary>质量指标行(明细,通用形状:主体 + 指标描述 + 时间 + 详情)。</summary>
public sealed record QualityDetailRow(string Subject, string? Metric, DateTime? At, string? Detail);

/// <summary>质量汇总行(Metric = 指标键)。</summary>
public sealed record QualitySummaryRow(string Metric, long Count);

/// <summary>
/// 数据质量报表端点(阶段 6.3):八项指标。全部查询强制时间界触发分区裁剪;
/// 同键不同值物理不可能((sensor_id, recorded_at) 自审查 M-1 起为数据库唯一索引),口径转义为"同传感器同小时值剧烈跳变"。
/// </summary>
public static class DataQualityEndpoints
{
    /// <summary>指标键 → 名称(前端图表/卡片标题用)。</summary>
    public static readonly IReadOnlyDictionary<string, string> MetricNames =
        new Dictionary<string, string>
        {
            ["no-data"] = "长期无数据",
            ["future-time"] = "未来时间",
            ["outlier"] = "异常值",
            ["hour-jump"] = "同小时值跳变",
            ["unmapped"] = "未映射设备",
            ["no-coord"] = "无坐标设备",
            ["watermark-gap"] = "水位差",
            ["consecutive-failures"] = "连续失败",
        };

    public static IEndpointRouteBuilder MapDataQualityEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/data-quality").WithTags("数据治理-数据质量");

        group.MapGet("/summary", SummaryAsync).RequirePermission(AppPermissions.DataQualityList)
            .ProducesEnvelope<IReadOnlyList<QualitySummaryRow>>();
        group.MapGet("/detail", DetailAsync).RequirePermission(AppPermissions.DataQualityList)
            .ProducesEnvelope<PagedResult<QualityDetailRow>>();

        return app;
    }

    /// <summary>八项计数一次返回。</summary>
    /// <remarks>
    /// 同一 DbContext 只有一条连接,禁止并行查询;且 CountAsync 一旦被调用就会立刻启动 SQL,
    /// 若先把 8 个 Task 全建出来再逐个 await 仍是并发执行(会抛"second operation was started")。
    /// 正确姿势:先建 SQL 文本,再逐一 await 执行。
    /// </remarks>
    private static async Task<IResult> SummaryAsync(
        XsBigDataDbContext db, IMemoryCache cache, IServiceScopeFactory scopeFactory,
        CancellationToken ct, int days = 30)
    {
        // 审查 XS-PERF-05:窗口上限从 366 收到 90,与 sensor_readings 保留策略对齐——
        // 更久远的分区数据质量口径对治理决策已无增益,却让单请求可覆盖全部保留分区
        days = Math.Clamp(days, 1, 90);
        // 审查 XS-PERF-05:8 条含 stddev_samp/date_trunc 的分区表重聚合按 (days) 缓存 10 分钟,
        // 且回源自建 scope(不捕获请求 DbContext/ct,审查 XS-PERF-04 同款)
        var rows = await Infrastructure.CacheEntryLoader.GetOrCreateAsync(
            cache, $"data-quality:summary:{days}", TimeSpan.FromMinutes(10),
            async (scopes, token) =>
            {
                using var scope = scopes.CreateScope();
                var scopedDb = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
                return await ComputeSummaryAsync(scopedDb, days, token);
            },
            scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyList<QualitySummaryRow>>.Ok(rows));
    }

    private static async Task<List<QualitySummaryRow>> ComputeSummaryAsync(
        XsBigDataDbContext db, int days, CancellationToken ct)
    {
        // 坑(同 AlertEvaluationService):原生 SQL 的 DateTime 参数 Npgsql 按 timestamptz 推断,
        // 须以文本参数 + ::timestamp 显式转换;now() 同理会话时区漂移,统一改应用侧本地时间
        var fromText = Infrastructure.BeijingClock.Now.AddDays(-days).ToString("yyyy-MM-dd HH:mm:ss");
        var nowText = Infrastructure.BeijingClock.Now.ToString("yyyy-MM-dd HH:mm:ss");

        FormattableString noDataSql = $"""
            SELECT count(*) AS "Value" FROM sensors s
            WHERE s.state AND NOT EXISTS (
                SELECT 1 FROM sensor_readings r
                WHERE r.sensor_id = s.id AND r.recorded_at >= {fromText}::timestamp)
            """;
        FormattableString futureTimeSql = $"""
            SELECT count(*) AS "Value" FROM sensor_readings
            WHERE recorded_at > {nowText}::timestamp + interval '1 day'
              AND recorded_at < {nowText}::timestamp + interval '1 year'
              AND recorded_at >= {fromText}::timestamp
            """;
        FormattableString outlierSql = $"""
            SELECT count(*) AS "Value" FROM (
                SELECT sensor_id FROM sensor_readings
                WHERE recorded_at >= {fromText}::timestamp AND recorded_at < {nowText}::timestamp
                GROUP BY sensor_id
                HAVING count(*) FILTER (WHERE value IS NOT NULL) > 10
                   AND stddev_samp(value) > 0
                   AND (max(value) > avg(value) + 5 * stddev_samp(value)
                     OR min(value) < avg(value) - 5 * stddev_samp(value))
            ) t
            """;
        FormattableString hourJumpSql = $"""
            SELECT count(*) AS "Value" FROM (
                SELECT sensor_id, date_trunc('hour', recorded_at) AS h
                FROM sensor_readings
                WHERE recorded_at >= {fromText}::timestamp AND recorded_at < {nowText}::timestamp
                GROUP BY sensor_id, date_trunc('hour', recorded_at)
                HAVING max(value) - min(value) > 1000
            ) t
            """;
        FormattableString unmappedSql = $"""
            SELECT count(*) AS "Value" FROM legacy_mirror.quarantine_readings
            WHERE reason = 'unmapped-device' AND status = 'pending'
            """;
        FormattableString noCoordSql = $"""
            SELECT count(*) AS "Value" FROM sensors s
            LEFT JOIN plots p ON p.id = s.plot_id
            WHERE s.state AND (s.plot_id IS NULL OR p.center_lng IS NULL OR p.center_lat IS NULL)
            """;
        FormattableString watermarkGapSql = $"""
            SELECT count(*) AS "Value" FROM legacy_mirror.etl_sync_state
            WHERE last_source_max_id IS NOT NULL AND last_source_max_id > last_id
            """;
        FormattableString failuresSql = $"""
            SELECT count(*) AS "Value" FROM legacy_mirror.etl_sync_state
            WHERE consecutive_failures > 0
            """;

        // 逐条先执行完再发起下一条(不能预先启动全部任务,见方法注释)。
        // 审查 2026-09-08 A-3:后三项直查 legacy_mirror,Migrator 未跑过(表不存在)时回 0,
        // 与 Quarantine/EtlGovernance 的就绪兜底同口径
        var mirrorReady = LegacyMirrorEnsure.IsQuarantineReady;
        var rows = new List<QualitySummaryRow>(MetricNames.Count)
        {
            new("no-data", await CountAsync(db, noDataSql, ct)),
            new("future-time", await CountAsync(db, futureTimeSql, ct)),
            new("outlier", await CountAsync(db, outlierSql, ct)),
            new("hour-jump", await CountAsync(db, hourJumpSql, ct)),
            new("unmapped", mirrorReady ? await CountAsync(db, unmappedSql, ct) : 0),
            new("no-coord", await CountAsync(db, noCoordSql, ct)),
            new("watermark-gap", mirrorReady ? await CountAsync(db, watermarkGapSql, ct) : 0),
            new("consecutive-failures", mirrorReady ? await CountAsync(db, failuresSql, ct) : 0),
        };
        return rows;
    }

    /// <summary>指标明细(分页;subject = 传感器编号/作业键等主体标识)。</summary>
    private static async Task<IResult> DetailAsync(
        XsBigDataDbContext db, CancellationToken ct,
        string metric, int page = 1, int pageSize = QueryLimits.PageSizeMedium, int days = 30)
    {
        if (!MetricNames.ContainsKey(metric))
        {
            return Results.Ok(ApiResponse<object>.Fail($"未知指标:{metric}"));
        }

        // 审查 2026-09-08 A-3:后三项直查 legacy_mirror,未就绪(Migrator 未跑过)时回空页而非裸 500
        if (metric is "unmapped" or "watermark-gap" or "consecutive-failures" && !LegacyMirrorEnsure.IsQuarantineReady)
        {
            return Results.Ok(ApiResponse<PagedResult<QualityDetailRow>>.Ok(new PagedResult<QualityDetailRow>([], 0)));
        }

        // 审查 XS-PERF-05:与 summary 同口径,窗口上限对齐保留策略
        days = Math.Clamp(days, 1, 90);
        Paging.Clamp(ref page, ref pageSize, 200);
        var fromText = Infrastructure.BeijingClock.Now.AddDays(-days).ToString("yyyy-MM-dd HH:mm:ss");
        var nowText = Infrastructure.BeijingClock.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var offset = (page - 1) * pageSize;

        FormattableString sql = metric switch
        {
            "no-data" => $"""
                SELECT s.code AS subject, s.name AS metric, NULL::timestamp AS at,
                       '近 ' || {days} || ' 天无读数' AS detail
                FROM sensors s
                WHERE s.state AND NOT EXISTS (
                    SELECT 1 FROM sensor_readings r
                    WHERE r.sensor_id = s.id AND r.recorded_at >= {fromText}::timestamp)
                ORDER BY s.code OFFSET {offset} LIMIT {pageSize}
                """,
            "future-time" => $"""
                SELECT s.code AS subject, NULL AS metric, r.recorded_at AS at,
                       '读数时间 ' || r.recorded_at::text AS detail
                FROM sensor_readings r
                JOIN sensors s ON s.id = r.sensor_id
                WHERE r.recorded_at > {nowText}::timestamp + interval '1 day'
                  AND r.recorded_at < {nowText}::timestamp + interval '1 year'
                  AND r.recorded_at >= {fromText}::timestamp
                ORDER BY r.recorded_at OFFSET {offset} LIMIT {pageSize}
                """,
            "outlier" => $"""
                SELECT s.code AS subject,
                       'max=' || round(g.max_value::numeric, 3) || ', min=' || round(g.min_value::numeric, 3) AS metric,
                       NULL::timestamp AS at,
                       '均值 ' || round(g.avg_value::numeric, 3) || ' ± ' || round(g.std_value::numeric, 3) AS detail
                FROM (
                    SELECT sensor_id, max(value) AS max_value, min(value) AS min_value,
                           avg(value) AS avg_value, stddev_samp(value) AS std_value
                    FROM sensor_readings
                    WHERE recorded_at >= {fromText}::timestamp AND recorded_at < {nowText}::timestamp
                    GROUP BY sensor_id
                    HAVING count(*) FILTER (WHERE value IS NOT NULL) > 10
                       AND stddev_samp(value) > 0
                       AND (max(value) > avg(value) + 5 * stddev_samp(value)
                         OR min(value) < avg(value) - 5 * stddev_samp(value))
                ) g
                JOIN sensors s ON s.id = g.sensor_id
                ORDER BY s.code OFFSET {offset} LIMIT {pageSize}
                """,
            "hour-jump" => $"""
                SELECT s.code AS subject, '幅度 ' || round((max(r.value) - min(r.value))::numeric, 3) AS metric,
                       date_trunc('hour', r.recorded_at) AS at,
                       '同小时值剧烈跳变(>1000)' AS detail
                FROM sensor_readings r
                JOIN sensors s ON s.id = r.sensor_id
                WHERE r.recorded_at >= {fromText}::timestamp AND r.recorded_at < {nowText}::timestamp
                GROUP BY s.code, date_trunc('hour', r.recorded_at)
                HAVING max(r.value) - min(r.value) > 1000
                ORDER BY 3 DESC OFFSET {offset} LIMIT {pageSize}
                """,
            "unmapped" => $"""
                SELECT coalesce(device_code, '设备 ' || device_id) AS subject,
                       reason AS metric, report_time AS at,
                       '值 ' || coalesce(report_value, '空') || '(待映射)' AS detail
                FROM legacy_mirror.quarantine_readings
                WHERE reason = 'unmapped-device' AND status = 'pending'
                ORDER BY batch_at DESC OFFSET {offset} LIMIT {pageSize}
                """,
            "no-coord" => $"""
                SELECT s.code AS subject, s.name AS metric, NULL::timestamp AS at,
                       CASE WHEN s.plot_id IS NULL THEN '未挂接地块' ELSE '地块缺中心坐标' END AS detail
                FROM sensors s
                LEFT JOIN plots p ON p.id = s.plot_id
                WHERE s.state AND (s.plot_id IS NULL OR p.center_lng IS NULL OR p.center_lat IS NULL)
                ORDER BY s.code OFFSET {offset} LIMIT {pageSize}
                """,
            "watermark-gap" => $"""
                SELECT job_key AS subject, '落后 ' || (last_source_max_id - last_id) AS metric,
                       lag_since AS at, '水位 ' || last_id || ' / 源端 ' || last_source_max_id AS detail
                FROM legacy_mirror.etl_sync_state
                WHERE last_source_max_id IS NOT NULL AND last_source_max_id > last_id
                ORDER BY job_key OFFSET {offset} LIMIT {pageSize}
                """,
            _ => $"""
                SELECT job_key AS subject, '连败 ' || consecutive_failures || ' 次' AS metric,
                       last_run_at AS at, coalesce(last_error, '(无错误详情)') AS detail
                FROM legacy_mirror.etl_sync_state
                WHERE consecutive_failures > 0
                ORDER BY job_key OFFSET {offset} LIMIT {pageSize}
                """,
        };

        var items = await db.Database.SqlQuery<QualityDetailRow>(sql).ToListAsync(ct);
        // 明细聚合 SQL 代价高,不重复执行 count;total 用"是否有下一页"的近似值(前端"下一页"可用)
        var total = items.Count < pageSize ? offset + items.Count : offset + pageSize + 1;
        return Results.Ok(ApiResponse<PagedResult<QualityDetailRow>>.Ok(new(items, total)));
    }

    private static async Task<long> CountAsync(XsBigDataDbContext db, FormattableString sql, CancellationToken ct) =>
        await db.Database.SqlQuery<long>(sql).SingleAsync(ct);
}
