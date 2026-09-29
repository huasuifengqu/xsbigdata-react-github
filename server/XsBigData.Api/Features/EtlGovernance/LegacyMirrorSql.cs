using System.Runtime.CompilerServices;

namespace XsBigData.Api.Features.EtlGovernance;

/// <summary>etl_sync_state 行(同步运维页作业卡片)。last_duration 为 PG interval,SQL 里 cast 成 text 规避 Npgsql 映射。</summary>
public sealed record EtlSyncStateRow(
    string JobKey, long LastId, DateTime? LastRunAt, string? LastDuration, long TotalRows,
    string? Note, DateTime? LastSuccessAt, string? LastError, int ConsecutiveFailures,
    long? LastSourceMaxId, DateTime? LagSince);

/// <summary>etl_sync_runs 行(运行明细)。</summary>
public sealed record SyncRunRow(
    long Id, string JobKey, DateTime StartedAt, DateTime? FinishedAt, string Status,
    long? SourceMaxIdBefore, long? SourceMaxIdAfter, long? WatermarkBefore, long? WatermarkAfter,
    long? ReadRows, long? InsertedRows, long? SkippedRows, long? QuarantinedRows, string? Error);

/// <summary>运行摘要(近 N 天按作业聚合)。</summary>
public sealed record RunsSummaryRow(
    string JobKey, long TotalRuns, long SuccessRuns, long FailedRuns, long RunningRuns,
    string? AvgDuration, long InsertedRows, long QuarantinedRows);

/// <summary>隔离读数行(处置页)。</summary>
public sealed record QuarantineRow(
    string LegacyTable, long LegacyId, long? DeviceId, string? DeviceCode,
    DateTime? ReportTime, string? ReportValue, string Reason, DateTime BatchAt,
    string Status, string? ClaimedBy, DateTime? ClaimedAt, DateTime? HandledAt, string? HandleNote);

/// <summary>隔离统计(按原因 × 状态计数,页面顶部徽标)。</summary>
public sealed record QuarantineSummaryRow(string Reason, string Status, long Count);

/// <summary>
/// legacy_mirror 原生 SQL 集中处:列名 snake_case 与 UseSnakeCaseNamingConvention 一致,
/// 全部经 FormattableString 参数化(防注入)。数据由 Migrator 的 etl 作业写入,API 只读 + 状态流转。
/// </summary>
public static class LegacyMirrorSql
{
    /// <summary>同步状态全量(小表,直接全取;健康态由前端按 consecutive_failures/lag_since 标色,不在 API 复算阈值)。</summary>
    /// <remarks>
    /// FromSql 投影 DTO 时,EF 按模型命名约定(snake_case)对照结果列名:
    /// 别名必须写成 snake_case(如 AS "consecutive_failures"),Pascal 别名(AS "ConsecutiveFailures")
    /// 匹配不上会抛 "required column ... was not present"(本文件各行均遵循)。
    /// </remarks>
    public static FormattableString SyncStates => $"""
        SELECT job_key AS "job_key", last_id AS "last_id", last_run_at AS "last_run_at",
               last_duration::text AS "last_duration", total_rows AS "total_rows", note AS "note",
               last_success_at AS "last_success_at", last_error AS "last_error",
               consecutive_failures AS "consecutive_failures",
               last_source_max_id AS "last_source_max_id", lag_since AS "lag_since"
        FROM legacy_mirror.etl_sync_state
        ORDER BY job_key
        """;

    /// <summary>SQL 片段(格式串 + 实参):WHERE 复用的载体,由 Compose 合并成完整 FormattableString。</summary>
    public sealed record SqlFragment(string Format, object?[] Args);

    /// <summary>
    /// 合并头段/WHERE 片段/尾段(tail 含 ORDER BY/OFFSET/LIMIT 等自有参数):按实参顺序重排占位符编号,
    /// 生成单一 FormattableString,保持全程参数化(防注入)且不产生嵌套 FormattableString(EF 不展开)。
    /// 实参顺序:头段 → WHERE 片段 → 尾段;头段占位符编号即其参数序(无需重排),where/tail 依次偏移。
    /// 各段以空格衔接(原始字符串闭合定界符独占一行时不含尾换行,分隔符必须由本方法补)。
    /// </summary>
    /// <remarks>internal 供参数编号单元测试直测(审查 M-6:编号错位会让 WHERE 过滤漂移,曾靠注释约定防护)。</remarks>
    internal static FormattableString Compose(FormattableString head, SqlFragment where, FormattableString tail)
    {
        var headArgs = head.GetArguments();
        var tailArgs = tail.GetArguments();
        // where 的占位符整体偏移到 head 实参之后,tail 再偏移到 head+where 实参之后
        var shiftedWhere = System.Text.RegularExpressions.Regex.Replace(
            where.Format, @"\{(\d+)\}", m => "{" + (int.Parse(m.Groups[1].Value) + headArgs.Length) + "}");
        var shiftedTail = System.Text.RegularExpressions.Regex.Replace(
            tail.Format, @"\{(\d+)\}",
            m => "{" + (int.Parse(m.Groups[1].Value) + headArgs.Length + where.Args.Length) + "}");
        return FormattableStringFactory.Create(
            head.Format + " " + shiftedWhere + " " + shiftedTail,
            [.. headArgs, .. where.Args, .. tailArgs]);
    }

    /// <summary>认领:pending → claimed,记认领人与时间;条件更新保证并发下不重复认领。</summary>
    public static FormattableString QuarantineClaim(SqlFragment where, string user) =>
        Compose($"""
            UPDATE legacy_mirror.quarantine_readings q
            SET status = 'claimed', claimed_by = {user}, claimed_at = now()
            WHERE
            """, where, $" AND q.status = 'pending'");

    /// <summary>忽略:pending 或本人认领的 claimed → ignored,必须填处置备注;他人认领的不可动。</summary>
    public static FormattableString QuarantineIgnore(SqlFragment where, string note, string user) =>
        Compose($"""
            UPDATE legacy_mirror.quarantine_readings q
            SET status = 'ignored', handled_at = now(), handle_note = {note},
                claimed_by = coalesce(q.claimed_by, {user}), claimed_at = coalesce(q.claimed_at, now())
            WHERE
            """, where, $" AND (q.status = 'pending' OR (q.status = 'claimed' AND q.claimed_by = {user}))");

    /// <summary>重放候选:本人认领的 unmapped-device 行的(表,行)键,按批次先后限量。
    /// 审查 2026-09-08 A-2:SqlQuery 投影别名必须 snake_case(全库 snake_case 命名约定),
    /// Pascal 别名在结果集里匹配不上属性列,会抛 "required column was not present"。</summary>
    public static FormattableString QuarantineClaimedKeys(SqlFragment where, string user, int limit) =>
        Compose($"""
            SELECT legacy_table, legacy_id
            FROM legacy_mirror.quarantine_readings q
            WHERE
            """, where, $" AND status = 'claimed' AND q.claimed_by = {user} AND reason = 'unmapped-device' ORDER BY batch_at LIMIT {limit}");

    /// <summary>重放收尾:被认领但不可重放的行(坏值/越界)置回 pending,注明原因交人工继续处置。</summary>
    public static FormattableString QuarantineRevertPending(SqlFragment where, string user) =>
        Compose($"""
            UPDATE legacy_mirror.quarantine_readings q
            SET status = 'pending', handled_at = now(),
                handle_note = CASE WHEN q.reason = 'bad-value' THEN '坏值不可重放' ELSE '时间越界不可重放' END
            WHERE
            """, where, $" AND q.status = 'claimed' AND q.claimed_by = {user} AND q.reason <> 'unmapped-device'");

    /// <summary>runs 明细/计数共用 WHERE(A-P2-11:原先明细分页与计数各写一遍,易漂移)。</summary>
    /// <remarks>
    /// 筛选值为 null 时裸参数 `{N}` 会抛 42P08(无法确定参数类型),统一显式 ::text;
    /// 时间参数只可传文本 + ::timestamp(Npgsql 把裸 DateTime 当 timestamptz,拒 Kind=Local)。
    /// </remarks>
    private static SqlFragment RunsWhere(DateTime from, DateTime to, string? jobKey, string? status) => new(
        "started_at >= {0}::timestamp AND started_at < {1}::timestamp" +
        " AND ({2}::text IS NULL OR job_key = {2})" +
        " AND ({3}::text IS NULL OR status = {3})",
        [Text(from), Text(to), jobKey, status]);

    /// <summary>原生 SQL 的 DateTime 参数按 timestamptz 推断(只收 UTC),与库内 timestamp 列不匹配;
    /// 统一以文本参数 + ::timestamp 显式转换绕开 Kind 校验(口径同 AlertEvaluationService)。</summary>
    private static string Text(DateTime value) => value.ToString("yyyy-MM-dd HH:mm:ss");

    /// <summary>运行明细分页查询(from/to 必带:runs 表量随 daemon 周期增长)。</summary>
    public static FormattableString SyncRuns(DateTime from, DateTime to, string? jobKey, string? status, int offset, int limit) =>
        Compose($"""
        SELECT id AS "id", job_key AS "job_key", started_at AS "started_at", finished_at AS "finished_at",
               status AS "status", source_max_id_before AS "source_max_id_before",
               source_max_id_after AS "source_max_id_after", watermark_before AS "watermark_before",
               watermark_after AS "watermark_after", read_rows AS "read_rows",
               inserted_rows AS "inserted_rows", skipped_rows AS "skipped_rows",
               quarantined_rows AS "quarantined_rows", error AS "error"
        FROM legacy_mirror.etl_sync_runs
        WHERE
        """, RunsWhere(from, to, jobKey, status), $"""
        ORDER BY started_at DESC, id DESC
        OFFSET {offset} LIMIT {limit}
        """);

    public static FormattableString SyncRunsCount(DateTime from, DateTime to, string? jobKey, string? status) =>
        Compose($"""
        SELECT count(*) AS "Value"
        FROM legacy_mirror.etl_sync_runs
        WHERE
        """, RunsWhere(from, to, jobKey, status), $" ");

    public static FormattableString RunsSummary(DateTime from, DateTime to) => $"""
        SELECT job_key AS "job_key", count(*) AS "total_runs",
               count(*) FILTER (WHERE status = 'success') AS "success_runs",
               count(*) FILTER (WHERE status = 'failed') AS "failed_runs",
               count(*) FILTER (WHERE status = 'running') AS "running_runs",
               avg(finished_at - started_at)::text AS "avg_duration",
               coalesce(sum(inserted_rows), 0) AS "inserted_rows",
               coalesce(sum(quarantined_rows), 0) AS "quarantined_rows"
        FROM legacy_mirror.etl_sync_runs
        WHERE started_at >= {Text(from)}::timestamp AND started_at < {Text(to)}::timestamp
        GROUP BY job_key
        ORDER BY job_key
        """;

    /// <summary>隔离读数明细/计数共用 WHERE(A-P2-11:与 SyncRunsWhere 同理去重)。</summary>
    /// <remarks>时间参数走文本 + ::timestamp(裸 DateTime 会被 Npgsql 当 timestamptz,拒 Kind=Local);
    /// reason/status/deviceCode 可为 null,裸参数会 42P08,统一显式 ::text。</remarks>
    private static SqlFragment QuarantineWhere(DateTime from, DateTime to, string? reason, string? status, string? deviceCode) => new(
        "batch_at >= {0}::timestamp AND batch_at < {1}::timestamp" +
        " AND ({2}::text IS NULL OR reason = {2})" +
        " AND ({3}::text IS NULL OR status = {3})" +
        // 审查 XS-SEC-09:LIKE 配合 ESCAPE '\',deviceCode 的 % _ \ 已在调用方转义
        " AND ({4}::text IS NULL OR device_code LIKE {4} ESCAPE '\\')",
        [Text(from), Text(to), reason, status, deviceCode]);

    /// <summary>隔离读数分页(from/to 作用于 batch_at;deviceCode 前缀匹配)。</summary>
    public static FormattableString QuarantineList(
        DateTime from, DateTime to, string? reason, string? status, string? deviceCode, int offset, int limit) =>
        Compose($"""
        SELECT legacy_table AS "legacy_table", legacy_id AS "legacy_id", device_id AS "device_id",
               device_code AS "device_code", report_time AS "report_time", report_value AS "report_value",
               reason AS "reason", batch_at AS "batch_at", status AS "status",
               claimed_by AS "claimed_by", claimed_at AS "claimed_at", handled_at AS "handled_at",
               handle_note AS "handle_note"
        FROM legacy_mirror.quarantine_readings
        WHERE
        """, QuarantineWhere(from, to, reason, status, deviceCode), $"""
        ORDER BY batch_at DESC, legacy_table, legacy_id
        OFFSET {offset} LIMIT {limit}
        """);

    public static FormattableString QuarantineListCount(
        DateTime from, DateTime to, string? reason, string? status, string? deviceCode) =>
        Compose($"""
        SELECT count(*) AS "Value"
        FROM legacy_mirror.quarantine_readings
        WHERE
        """, QuarantineWhere(from, to, reason, status, deviceCode), $" ");

    /// <summary>隔离统计(A-P2-5:补时间界口径,与 QuarantineList 同为 batch_at >= from AND &lt; to,防全表聚合)。
    /// 审查 2026-09-08 A-2:别名 snake_case(同 QuarantineClaimedKeys 处说明)。</summary>
    public static FormattableString QuarantineSummary(DateTime from, DateTime to) => $"""
        SELECT reason, status, count(*)
        FROM legacy_mirror.quarantine_readings
        WHERE batch_at >= {Text(from)}::timestamp AND batch_at < {Text(to)}::timestamp
        GROUP BY reason, status
        """;

    /// <summary>
    /// 隔离重放 SQL(M-1:模板单一生成于 Contracts.QuarantineSql.Replay,与 Migrator 侧重放共用同一份;
    /// 本方法仅注入 API 侧状态过滤——只动"被当前用户认领"的行)。
    /// 返回裸 SQL 文本:占位符 {0} = claimed_by 参数;keyClause 为追加的键集过滤
    /// (形如 " AND ((q.legacy_table = {1} AND q.legacy_id = {2}) ...)",占位符编号相对调用方参数列表,空串表示不加限)。
    /// </summary>
    public static string QuarantineReplay(string keyClause) =>
        Contracts.QuarantineSql.Replay($"q.status = 'claimed' AND q.claimed_by = {{0}}{keyClause}");
}
