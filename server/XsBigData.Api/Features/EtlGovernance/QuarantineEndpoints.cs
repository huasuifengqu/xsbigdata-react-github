using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.EtlGovernance;

/// <summary>隔离数据处置动作(认领/忽略/重放)请求体。Ids 为空时按筛选条件(状态/原因/时间窗)批量生效。</summary>
public sealed record QuarantineHandleRequest(
    IReadOnlyList<QuarantineKey>? Ids, string? Reason, string? Status,
    DateTime? From, DateTime? To,
    // 审查 L-9:备注同时进业务表与审计日志,无上限可被塞出超长文本;.NET 10 Minimal API 验证自动 400
    [property: MaxLength(500)] string? Note);

/// <summary>隔离数据行唯一键(与表 PK 一致)。</summary>
public sealed record QuarantineKey(string LegacyTable, long LegacyId);

/// <summary>
/// 隔离数据处置端点(阶段 6.3):认领 → 重放/忽略 的状态机流转。
/// 铁律:禁止删除代替状态流转——本组端点无任何 DELETE;重放是条件 UPDATE + 合并进 sensor_readings,
/// 忽略是 UPDATE status='ignored'。所有动作写审计日志。
/// </summary>
public static class QuarantineEndpoints
{
    private const int MaxPageSize = 200;

    /// <summary>API 侧单次重放行数上限:与 Migrator 批跑并发时降低分区索引死锁风险。</summary>
    private const int MaxReplayBatch = 500;

    private const int MaxFilterIds = 1000;

    /// <summary>合法原因/状态白名单(自由文本一律拒之门外,不进 SQL 判断)。</summary>
    private static readonly IReadOnlySet<string> Reasons =
        new HashSet<string> { "unmapped-device", "bad-value", "time-out-of-range" };
    private static readonly IReadOnlySet<string> Statuses =
        new HashSet<string> { "pending", "claimed", "ignored", "replayed" };

    public static IEndpointRouteBuilder MapQuarantineEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/quarantine").WithTags("数据治理-隔离数据");

        group.MapGet("/", ListAsync).RequirePermission(AppPermissions.QuarantineList)
            .ProducesEnvelope<PagedResult<QuarantineRow>>();
        group.MapGet("/summary", SummaryAsync).RequirePermission(AppPermissions.QuarantineList)
            .ProducesEnvelope<IReadOnlyList<QuarantineSummaryRow>>();
        group.MapPost("/claim", ClaimAsync).RequirePermission(AppPermissions.QuarantineHandle)
            .ProducesEnvelope();
        group.MapPost("/ignore", IgnoreAsync).RequirePermission(AppPermissions.QuarantineHandle)
            .ProducesEnvelope();
        group.MapPost("/replay", ReplayAsync).RequirePermission(AppPermissions.QuarantineHandle)
            .ProducesEnvelope();

        return app;
    }

    private static async Task<IResult> ListAsync(
        XsBigDataDbContext db, CancellationToken ct,
        int page = 1, int pageSize = QueryLimits.PageSizeMedium,
        string? reason = null, string? status = null, string? deviceCode = null,
        DateTime? from = null, DateTime? to = null)
    {
        from ??= Infrastructure.BeijingClock.Now.AddDays(-30);
        to ??= Infrastructure.BeijingClock.Now;
        if (to.Value <= from.Value)
        {
            return Results.Ok(ApiResponse<object>.Fail("时间范围无效:to 必须晚于 from"));
        }

        if ((to.Value - from.Value).TotalDays > 366)
        {
            return Results.Ok(ApiResponse<object>.Fail("时间范围过大,单次最长 366 天"));
        }

        Paging.Clamp(ref page, ref pageSize, MaxPageSize);
        if (!LegacyMirrorEnsure.IsQuarantineReady)
        {
            return Results.Ok(ApiResponse<PagedResult<QuarantineRow>>.Ok(new PagedResult<QuarantineRow>([], 0)));
        }

        // 审查 XS-SEC-09:转义 LIKE 通配符并显式 ESCAPE,防 "%" 输入退化为全表匹配
        deviceCode = string.IsNullOrWhiteSpace(deviceCode) ? null : $"%{deviceCode.Trim().Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_")}%";
        var total = await db.Database
            .SqlQuery<long>(LegacyMirrorSql.QuarantineListCount(from.Value, to.Value, reason, status, deviceCode))
            .SingleAsync(ct);
        var items = await db.Database
            .SqlQuery<QuarantineRow>(LegacyMirrorSql.QuarantineList(
                from.Value, to.Value, reason, status, deviceCode, (page - 1) * pageSize, pageSize))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<QuarantineRow>>.Ok(new(items, (int)total)));
    }

    private static async Task<IResult> SummaryAsync(
        XsBigDataDbContext db, CancellationToken ct,
        DateTime? from = null, DateTime? to = null)
    {
        from ??= Infrastructure.BeijingClock.Now.AddDays(-30);
        to ??= Infrastructure.BeijingClock.Now;
        if (to.Value <= from.Value)
        {
            return Results.Ok(ApiResponse<object>.Fail("时间范围无效:to 必须晚于 from"));
        }

        if ((to.Value - from.Value).TotalDays > 366)
        {
            return Results.Ok(ApiResponse<object>.Fail("时间范围过大,单次最长 366 天"));
        }

        if (!LegacyMirrorEnsure.IsQuarantineReady)
        {
            return Results.Ok(ApiResponse<IReadOnlyList<QuarantineSummaryRow>>.Ok([]));
        }

        var rows = await db.Database
            .SqlQuery<QuarantineSummaryRow>(LegacyMirrorSql.QuarantineSummary(from.Value, to.Value))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<QuarantineSummaryRow>>.Ok(rows));
    }

    /// <summary>认领:pending → claimed(记录认领人/时间)。条件更新保证并发下不重复认领。</summary>
    private static async Task<IResult> ClaimAsync(
        QuarantineHandleRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        if (!LegacyMirrorEnsure.IsQuarantineReady)
        {
            return Results.Ok(ApiResult.Fail("数据同步通道未就绪,请稍后重试"));
        }

        var user = http.User.CurrentUserName;
        var (filter, ok) = BuildFilter(req, requireStatus: "pending");
        if (!ok)
        {
            return Results.Ok(ApiResult.Fail("认领条件无效"));
        }

        // 审查整改(消除 EF1003):WHERE 片段与动作 SQL 全程 FormattableString 参数化
        // ExecuteSql 即时执行,不经 SaveChanges:显式事务包住"更新+审计"保证原子(审计失败则更新一并回滚)
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var affected = await db.Database.ExecuteSqlAsync(LegacyMirrorSql.QuarantineClaim(filter, user), ct);
        if (affected == 0)
        {
            return Results.Ok(ApiResult.Fail("没有可认领的行(可能已被他人处理)"));
        }

        await audit.LogAsync(http.User.CurrentUserId, user, "数据治理",
            $"认领隔离读数 {affected} 行(等待重放或忽略)", ct);
        await tx.CommitAsync(ct);
        return Results.Ok(ApiResult.Ok($"已认领 {affected} 行"));
    }

    /// <summary>忽略:pending 或本人认领的 claimed → ignored,必须填处置备注;他人认领的不可动。</summary>
    private static async Task<IResult> IgnoreAsync(
        QuarantineHandleRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        if (!LegacyMirrorEnsure.IsQuarantineReady)
        {
            return Results.Ok(ApiResult.Fail("数据同步通道未就绪,请稍后重试"));
        }

        var note = req.Note?.Trim();
        if (string.IsNullOrEmpty(note))
        {
            return Results.Ok(ApiResult.Fail("忽略必须填写处置备注"));
        }

        var user = http.User.CurrentUserName;
        var (filter, ok) = BuildFilter(req, requireStatus: null);
        if (!ok)
        {
            return Results.Ok(ApiResult.Fail("忽略条件无效"));
        }

        // 审查整改(消除 EF1003):同认领动作,SQL 收敛到 LegacyMirrorSql 参数化工厂
        // ExecuteSql 即时执行,不经 SaveChanges:显式事务包住"更新+审计"保证原子(审计失败则更新一并回滚)
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var affected = await db.Database.ExecuteSqlAsync(LegacyMirrorSql.QuarantineIgnore(filter, note, user), ct);
        if (affected == 0)
        {
            return Results.Ok(ApiResult.Fail("没有可忽略的行(可能已被处理或被他人认领)"));
        }

        await audit.LogAsync(http.User.CurrentUserId, user, "数据治理",
            $"忽略隔离读数 {affected} 行,备注:{note}", ct);
        await tx.CommitAsync(ct);
        return Results.Ok(ApiResult.Ok($"已忽略 {affected} 行"));
    }

    /// <summary>
    /// 重放:本人认领的行 → replayed,合并进 sensor_readings(仅 unmapped-device 且值/时间合法的行);
    /// 坏值/越界行置回 pending 并注明原因,交人工继续处置。数据与 SensorReadingPipeline.BuildReplaySql 同构。
    /// </summary>
    private static async Task<IResult> ReplayAsync(
        QuarantineHandleRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        Microsoft.Extensions.Options.IOptions<Infrastructure.Partitioning.PartitioningOptions> partitionOptions,
        CancellationToken ct)
    {
        if (!LegacyMirrorEnsure.IsQuarantineReady)
        {
            return Results.Ok(ApiResult.Fail("数据同步通道未就绪,请稍后重试"));
        }

        var user = http.User.CurrentUserName;
        var (filter, ok) = BuildFilter(req, requireStatus: "claimed");
        if (!ok)
        {
            return Results.Ok(ApiResult.Fail("重放条件无效"));
        }

        // 重放对象固定为本人认领的 unmapped-device 行;行数上限防与 Migrator 批跑并发死锁
        // (审查整改:消除 EF1003,查询改走 FormattableString 参数化)
        var claimed = await db.Database
            .SqlQuery<QuarantineKey>(LegacyMirrorSql.QuarantineClaimedKeys(filter, user, MaxReplayBatch))
            .ToListAsync(ct);
        if (claimed.Count == 0)
        {
            return Results.Ok(ApiResult.Fail("没有本人认领且可重放的行(仅未映射设备类可重放)"));
        }

        // 步骤 1(事务外):补建读数时间涉及的月分区。DDL 隐式提交,放进重放事务会把
        // 后续 DML 一起拽出事务语义(且提前占用锁);分区创建幂等,失败可直接整体报错回滚-free
        await EnsurePartitionsForReplayAsync(db, partitionOptions.Value.CreateAheadMonths, user, ct);

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        // 步骤 2:执行与 Migrator 同构的合并 SQL,范围限定为本次查出的键集
        // (原实现只按 claimed_by 过滤,会无视用户勾选的行集,误重放该用户名下其他批次认领的行)
        var replayArgs = new List<object> { user };
        var keys = string.Join(" OR ", claimed.Select(k =>
        {
            // legacy_table 虽经库内写入约定,此处仍参数化,彻底杜绝注入面
            var tIdx = replayArgs.Count;
            replayArgs.Add(k.LegacyTable);
            var idIdx = replayArgs.Count;
            replayArgs.Add(k.LegacyId);
            return $"(q.legacy_table = {{{tIdx}}} AND q.legacy_id = {{{idIdx}}})";
        }));
        var moved = await db.Database.ExecuteSqlRawAsync(
            LegacyMirrorSql.QuarantineReplay($" AND ({keys})"), replayArgs, ct);

        // 步骤 3:剩余被认领但不可重放的行(坏值/越界)置回 pending,注明原因
        // (审查整改:消除 EF1003,同上走参数化工厂)
        await db.Database.ExecuteSqlAsync(LegacyMirrorSql.QuarantineRevertPending(filter, user), ct);

        // 审计移入既有重放事务:与业务更新同事务原子提交(原实现审计在 Commit 之后另起一次落库)
        await audit.LogAsync(http.User.CurrentUserId, user, "数据治理",
            $"重放隔离读数:标记 {moved} 行(转入/同键已存在)", ct);
        await tx.CommitAsync(ct);
        return Results.Ok(ApiResult.Ok($"重放完成,标记 {moved} 行"));
    }

    /// <summary>筛选条件无效时返回的空过滤片段(恒 false,调用方按 Ok=false 直接短路)。</summary>
    private static readonly LegacyMirrorSql.SqlFragment InvalidFilter = new("1 = 0", []);

    /// <summary>
    /// 构造处置动作的 WHERE 片段:Ids 精确键或状态/原因/时间窗筛选;reason/status 白名单校验。
    /// 返回 <see cref="SqlFragment"/>(占位符 {N} 从 0 编号,与 Args 一一对应),由 LegacyMirrorSql
    /// 的工厂方法合并成单一 FormattableString 参数化执行(审查整改:消除 EF1003,
    /// 不再让调用方手工编号追加参数,避免裸 SQL 文本与参数列表错位)。
    /// </summary>
    private static (LegacyMirrorSql.SqlFragment Where, bool Ok) BuildFilter(QuarantineHandleRequest req, string? requireStatus)
    {
        var status = req.Status;
        if (status is not null && !Statuses.Contains(status))
        {
            return (InvalidFilter, false);
        }

        if (req.Reason is not null && !Reasons.Contains(req.Reason))
        {
            return (InvalidFilter, false);
        }

        if (requireStatus is not null && status is not null && status != requireStatus)
        {
            return (InvalidFilter, false);
        }

        if (req.Ids is { Count: > 0 })
        {
            // Ids 为结构化键(text/bigint),数量上限防超长 SQL
            if (req.Ids.Count > MaxFilterIds)
            {
                return (InvalidFilter, false);
            }

            // legacy_table 白名单校验保留作纵深防御:键集虽已参数化,仍拒绝异常表名混入业务面
            if (req.Ids.Any(k => !IsValidLegacyTable(k.LegacyTable)))
            {
                return (InvalidFilter, false);
            }

            var args = new List<object>();
            var keys = string.Join(" OR ", req.Ids.Select(k =>
            {
                args.Add(k.LegacyTable);
                args.Add(k.LegacyId);
                var i = args.Count - 2;
                return $"(q.legacy_table = {{{i}}} AND q.legacy_id = {{{i + 1}}})";
            }));
            return (new LegacyMirrorSql.SqlFragment($"({keys})", [.. args]), true);
        }

        var from = req.From ?? Infrastructure.BeijingClock.Now.AddDays(-30);
        var to = req.To ?? Infrastructure.BeijingClock.Now;
        if (to <= from)
        {
            return (InvalidFilter, false);
        }

        // 占位符编号即参数顺序:from=0, to=1, reason=2, status=3(reason/status 允许为 null,作为 SQL 参数合法);
        // null 参数加 ::text 防 42P08(无法确定参数类型),时间已文本化 + ::timestamp(口径同 LegacyMirrorSql)
        return (new LegacyMirrorSql.SqlFragment(
            "q.batch_at >= {0}::timestamp AND q.batch_at < {1}::timestamp" +
            " AND ({2}::text IS NULL OR q.reason = {2}) AND ({3}::text IS NULL OR q.status = {3})",
            [from.ToString("yyyy-MM-dd HH:mm:ss"), to.ToString("yyyy-MM-dd HH:mm:ss"), req.Reason!, status!]), true);
    }

    /// <summary>重放补分区的月下界:初始迁移/旧镜像数据的最早读数月份(2022-09),防 min(report_time) 异常过早。</summary>
    private static readonly DateTime ReplayPartitionFloor = new(2022, 9, 1);

    /// <summary>
    /// 为重放涉及的读数时间补建月分区(仅当前用户认领的行,分区创建幂等)。
    /// 上界与 PartitioningOptions.CreateAheadMonths 对齐(巡检预建到当月+N,重放补建保持同一提前量)。
    /// </summary>
    private static async Task EnsurePartitionsForReplayAsync(
        XsBigDataDbContext db, int createAheadMonths, string user, CancellationToken ct)
    {
        // 限定 status='claimed' 可走 ix_quarantine_status(status, batch_at) 索引;
        // 再按 claimed_by 收窄到本次重放者名下,缩小 min(report_time) 的扫描面
        var min = await db.Database
            .SqlQuery<DateTime?>($"""
                SELECT min(report_time) AS "Value" FROM legacy_mirror.quarantine_readings
                WHERE status = 'claimed' AND claimed_by = {user}
                """)
            .SingleAsync(ct);
        var cursor = (min ?? Infrastructure.BeijingClock.Today).Date;
        cursor = new DateTime(cursor.Year, cursor.Month, 1);
        cursor = cursor < ReplayPartitionFloor ? ReplayPartitionFloor : cursor;
        var end = new DateTime(Infrastructure.BeijingClock.Today.Year, Infrastructure.BeijingClock.Today.Month, 1).AddMonths(createAheadMonths);
        while (cursor <= end)
        {
            var next = cursor.AddMonths(1);
            // DDL 无参数,改走 ExecuteSqlRawAsync 纯文本执行;日期由本服务生成,无注入面
            // (FormattableString 版会对整句做参数化解析,与 DDL 语法不兼容)
            // 审查 N-20:FormattableString.Invariant 单次构建
            // 边界日期必须带单引号(同 PartitionMaintenanceService:未引值会被 PG 当整数运算,42804)
            var createSql = FormattableString.Invariant($"CREATE TABLE IF NOT EXISTS {Contracts.PartitionNaming.Month("sensor_readings", cursor)} PARTITION OF sensor_readings FOR VALUES FROM ('{cursor:yyyy-MM-dd}') TO ('{next:yyyy-MM-dd}')");
            await db.Database.ExecuteSqlRawAsync(createSql, ct);
            cursor = next;
        }
    }

    /// <summary>legacy_table 合法值校验:仅允许字母/数字/下划线/点,长度 1~128,防 SQL 注入。</summary>
    private static bool IsValidLegacyTable(string table) =>
        table.Length is >= 1 and <= 128
        && table.All(c => char.IsLetterOrDigit(c) || c is '_' or '.');

}
