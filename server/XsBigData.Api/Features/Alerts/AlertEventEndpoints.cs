using System.Security.Claims;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Alerting;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Alerts;

/// <summary>告警事件行(列表/推送共用形状)。枚举经 JsonStringEnumConverter 以字符串序列化。
/// BaseId 仅实时推送填充(供前端按当前基地静默丢弃,改造计划的已知简化:AlertHub 不分房间);列表行恒为 0。</summary>
public sealed record AlertEventRow(
    long Id, AlertTargetType TargetType, int TargetId, string TargetName,
    AlertType AlertType, double? Value, double? Threshold, string? Content,
    AlertNotifyState NotifyState, string? NotifyError, DateTime? NotifiedAt,
    bool IsRead, DateTime? ReadAt, DateTime? ResolvedAt, DateTime OccurredAt,
    int BaseId = 0);

/// <summary>AlertEvent → AlertEventRow 唯一映射(列表投影与推送载荷共用,消除双写漂移)。</summary>
public static class AlertEventMappings
{
    public static AlertEventRow ToRow(this AlertEvent e) => new(
        e.Id, e.TargetType, e.TargetId, e.TargetName,
        e.AlertType, e.Value, e.Threshold, e.Content,
        e.NotifyState, e.NotifyError, e.NotifiedAt,
        e.IsRead, e.ReadAt, e.ResolvedAt, e.OccurredAt);

    /// <summary>推送行:附带归属基地 id(解析不出 = 0,前端按当前基地过滤时 0 视为全域告警不丢弃)。</summary>
    public static AlertEventRow ToPushRow(this AlertEvent e, int baseId) => e.ToRow() with { BaseId = baseId };
}

/// <summary>
/// 告警事件端点:事件由系统产生,人工只读(不加 add/edit/delete);
/// 查询强制带时间范围触发分区裁剪;标读/手动评估属管理面动作,写审计。
/// </summary>
public static class AlertEventEndpoints
{
    /// <summary>单次查询最长跨度(天):防跨分区大范围扫描。</summary>
    private const int MaxQueryDays = QueryLimits.MaxQueryDays; /* 口径统一(A-P2-8) */

    /// <summary>缺省时间窗(天):安全审查 P2(2026-09-12)——from/to 全缺省时不再"全时间域"扫描。</summary>
    private const int DefaultQueryDays = 30;

    /// <summary>深分页上限(偏移行数):超过即要求收窄条件,消除 Skip 大偏移扫描。</summary>
    private const int MaxOffsetRows = 10_000;

    private const int MaxPageSize = 200;

    public static IEndpointRouteBuilder MapAlertEventEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/alert-events").WithTags("告警事件");

        group.MapGet("/", ListAsync).RequirePermission(AppPermissions.AlertEventList)
            .ProducesEnvelope<PagedResult<AlertEventRow>>()
            .WithDataScopeEnforced();
        // 安全审查 S4:评估走单飞锁,重负载端点挂组合限流策略(admin-write-heavy,见 AdminRateLimiter)
        group.MapPost("/evaluate", EvaluateAsync).RequirePermission(AppPermissions.AlertEventEvaluate)
            .RequireRateLimiting(AdminRateLimiter.WriteHeavyPolicyName)
            .ProducesEnvelope<int>();
        group.MapPost("/read", MarkReadAsync).RequirePermission(AppPermissions.AlertEventList)
            .ProducesEnvelope<int>()
            .WithDataScopeEnforced();
        group.MapGet("/unread-count", UnreadCountAsync).RequirePermission(AppPermissions.AlertEventList)
            .ProducesEnvelope<int>()
            .WithDataScopeEnforced();

        return app;
    }

    private static async Task<IResult> ListAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct,
        int page = 1, int pageSize = QueryLimits.PageSizeMedium,
        AlertTargetType? targetType = null, int? targetId = null, AlertNotifyState? notifyState = null,
        bool? isRead = null,
        DateTime? from = null, DateTime? to = null)
    {
        // 显式传入时做顺序与跨度校验;只传单边按半开区间过滤
        if (from.HasValue && to.HasValue)
        {
            if (to.Value <= from.Value)
            {
                return Results.Ok(ApiResponse<object>.Fail("时间范围无效:to 必须晚于 from"));
            }

            if ((to.Value - from.Value).TotalDays > MaxQueryDays)
            {
                return Results.Ok(ApiResponse<object>.Fail($"时间范围过大,单次最长 {MaxQueryDays} 天"));
            }
        }

        // 安全审查 P2(2026-09-12):缺省不再"全时间域"——from 缺省一律兜底近 30 天,
        // 保证每条查询都有下界触发分区裁剪(此前缺省跨全部 24 个月分区 Count+Skip/Take)。
        // 原"不限时间"决定(2026-09-09)的动机是历史未读告警落在 24h 兜底外导致铃铛恒空;
        // 30 天窗口在覆盖"历史未读"场景的同时收敛扫描面,更早的告警显式传 from 查询
        if (!from.HasValue)
        {
            from = Infrastructure.BeijingClock.Now.AddDays(-DefaultQueryDays);
        }

        // 安全审查 P2:深分页上界——offset 超限时要求收窄时间范围,而非无限 Skip
        Paging.Clamp(ref page, ref pageSize, MaxPageSize);
        if ((long)(page - 1) * pageSize > MaxOffsetRows)
        {
            return Results.Ok(ApiResponse<object>.Fail("页码过深,请缩小时间范围或增加筛选条件后查询"));
        }

        // 时间口径统一(A-P2-8):左闭右开 [from, to),与传感器流水/ETL 治理 SQL 一致。
        var query = db.AlertEvents.AsNoTracking();
        if (AlertScopeFilter.Build(db, await scopeCtx.GetAsync(ct)) is { } scopePredicate)
        {
            query = query.Where(scopePredicate);
        }

        if (from.HasValue)
        {
            query = query.Where(e => e.OccurredAt >= from.Value);
        }

        if (to.HasValue)
        {
            query = query.Where(e => e.OccurredAt < to.Value);
        }
        if (targetType.HasValue)
        {
            query = query.Where(e => e.TargetType == targetType);
        }

        if (targetId.HasValue)
        {
            query = query.Where(e => e.TargetId == targetId);
        }

        if (notifyState.HasValue)
        {
            query = query.Where(e => e.NotifyState == notifyState);
        }

        if (isRead.HasValue)
        {
            query = query.Where(e => e.IsRead == isRead);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(e => e.OccurredAt).ThenByDescending(e => e.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(e => e.ToRow())
            .ToListAsync(ct);

        return Results.Ok(ApiResponse<PagedResult<AlertEventRow>>.Ok(new(items, total)));
    }

    private static async Task<IResult> EvaluateAsync(
        AlertEvaluationService evaluator, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var created = await evaluator.EvaluateAsync(ct, source: AlertPushSources.Manual);
        if (created < 0)
        {
            return Results.Ok(ApiResponse<object>.Fail("评估正在进行中,请稍后再试"));
        }

        await audit.LogAsync(http.User.CurrentUserId, http.User.CurrentUserName, "告警",
            $"手动评估触发,新增 {created} 条事件", ct);
        return Results.Ok(ApiResponse<int>.Ok(created, $"评估完成,新增 {created} 条告警"));
    }

    /// <summary>
    /// 标读:Ids = 单行/当前页批量,All = 全部;ExecuteUpdate 一条 UPDATE 不物化实体;
    /// 完成后广播最新未读数同步多端(含他人标读的界面)。
    /// </summary>
    private static async Task<IResult> MarkReadAsync(
        MarkReadRequest req, XsBigDataDbContext db, IHubContext<AlertHub> hubContext,
        HttpContext http, AuditService audit, DataScopeContext scopeCtx, CancellationToken ct)
    {
        var now = Infrastructure.BeijingClock.Now;
        var scopePredicate = AlertScopeFilter.Build(db, await scopeCtx.GetAsync(ct));
        IQueryable<AlertEvent> query;
        if (req.All)
        {
            // 全部标读限定在可见集内(非全域用户不触碰允许集外告警);
            // 有意不带时间边界——"全部"即全时间域,跨分区扫描是该动作的显式语义,不与单页标读同口径
            query = db.AlertEvents.Where(e => !e.IsRead);
            if (scopePredicate is { } allPred)
            {
                query = query.Where(allPred);
            }
        }
        else if (req.Ids is { Length: > 0 })
        {
            var ids = req.Ids.Distinct().ToList();
            // 审查 2026-09-28:alert_events 主键为 (Id, OccurredAt),谓词仅按 Id 过滤会扫全部月分区
            // (自家规则见 AlertEvaluationService.NotifyBatchAsync 回写注释)。先一条 AsNoTracking
            // 投影取这批 Id 的 OccurredAt,更新谓词带上 [min, max] 边界恢复分区裁剪;
            // 边界不排除任何目标行(每个 Id 的 OccurredAt 必落在界内),外部响应行为不变
            var keyRows = await db.AlertEvents.AsNoTracking()
                .Where(e => ids.Contains(e.Id))
                .Select(e => new { e.Id, e.OccurredAt })
                .ToListAsync(ct);
            var minAt = keyRows.Count > 0 ? keyRows.Min(r => r.OccurredAt) : default(DateTime);
            var maxAt = keyRows.Count > 0 ? keyRows.Max(r => r.OccurredAt) : default(DateTime);
            query = db.AlertEvents
                .Where(e => ids.Contains(e.Id) && e.OccurredAt >= minAt && e.OccurredAt <= maxAt && !e.IsRead);
            if (scopePredicate is { } idsPred)
            {
                query = query.Where(idsPred);
            }
        }
        else
        {
            return Results.Ok(ApiResponse<object>.Fail("未指定要标读的事件"));
        }

        // ExecuteUpdate 即时执行,不经 SaveChanges:显式事务包住"更新+审计"保证原子(审计失败则更新一并回滚)
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var affected = await query.ExecuteUpdateAsync(s => s
            .SetProperty(e => e.IsRead, true)
            .SetProperty(e => e.ReadAt, now), ct);
        await audit.LogAsync(http.User.CurrentUserId, http.User.CurrentUserName, "告警",
            req.All ? $"全部标读 {affected} 条告警" : $"标记 {affected} 条告警已读", ct);
        await tx.CommitAsync(ct);
        // 广播 -1 触发各端按自己的数据范围重拉未读数(广播方无法代算他人范围,见 signalr 客户端基线重拉约定)
        await hubContext.Clients.All.SendAsync(AlertHub.ReadMethod, -1, ct);
        return Results.Ok(ApiResponse<int>.Ok(affected, $"已标读 {affected} 条"));
    }

    private static async Task<IResult> UnreadCountAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct)
    {
        var query = db.AlertEvents.Where(e => !e.IsRead);
        if (AlertScopeFilter.Build(db, await scopeCtx.GetAsync(ct)) is { } scopePredicate)
        {
            query = query.Where(scopePredicate);
        }

        var unread = await query.CountAsync(ct);
        return Results.Ok(ApiResponse<int>.Ok(unread));
    }

}

/// <summary>标读请求:Ids = 单行/当前页批量;All = 全部已读。</summary>
public sealed record MarkReadRequest(long[]? Ids = null, bool All = false);
