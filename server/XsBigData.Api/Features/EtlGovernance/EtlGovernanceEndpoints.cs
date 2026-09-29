using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.EtlGovernance;

/// <summary>
/// 同步运维端点(阶段 6.3,只读):水位/运行明细/摘要。健康阈值判定在 Migrator(daemon),
/// 此处不复算——前端按 consecutive_failures / lag_since / last_error 标色展示原始事实。
/// legacy_mirror 表缺失(Migrator 未跑过)时回空集,不抛错。
/// </summary>
public static class EtlGovernanceEndpoints
{
    private const int MaxPageSize = 200;

    public static IEndpointRouteBuilder MapEtlGovernanceEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/etl-governance").WithTags("数据治理-同步运维");

        group.MapGet("/sync-states", SyncStatesAsync).RequirePermission(AppPermissions.EtlGovernanceList)
            .ProducesEnvelope<IReadOnlyList<EtlSyncStateRow>>();
        group.MapGet("/sync-runs", SyncRunsAsync).RequirePermission(AppPermissions.EtlGovernanceList)
            .ProducesEnvelope<PagedResult<SyncRunRow>>();
        group.MapGet("/runs-summary", RunsSummaryAsync).RequirePermission(AppPermissions.EtlGovernanceList)
            .ProducesEnvelope<IReadOnlyList<RunsSummaryRow>>();

        return app;
    }

    private static async Task<IResult> SyncStatesAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        if (!LegacyMirrorEnsure.IsQuarantineReady)
        {
            return Results.Ok(ApiResponse<IReadOnlyList<EtlSyncStateRow>>.Ok([], "legacy_mirror 未就绪(Migrator 未运行)"));
        }

        var rows = await db.Database
            .SqlQuery<EtlSyncStateRow>(LegacyMirrorSql.SyncStates)
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<EtlSyncStateRow>>.Ok(rows));
    }

    private static async Task<IResult> SyncRunsAsync(
        XsBigDataDbContext db, CancellationToken ct,
        int page = 1, int pageSize = QueryLimits.PageSizeMedium,
        string? jobKey = null, string? status = null,
        DateTime? from = null, DateTime? to = null)
    {
        // 明细默认回落最近 24 小时并强制时间界:runs 表随 daemon 周期持续增长,不可无界扫描
        from ??= Infrastructure.BeijingClock.Now.AddHours(-24);
        to ??= Infrastructure.BeijingClock.Now;
        if (to.Value <= from.Value)
        {
            return Results.Ok(ApiResponse<object>.Fail("时间范围无效:to 必须晚于 from"));
        }

        if ((to.Value - from.Value).TotalDays > QueryLimits.MaxQueryDays)
        {
            return Results.Ok(ApiResponse<object>.Fail($"时间范围过大,单次最长 {QueryLimits.MaxQueryDays} 天"));
        }

        Paging.Clamp(ref page, ref pageSize, MaxPageSize);
        if (!LegacyMirrorEnsure.IsQuarantineReady)
        {
            return Results.Ok(ApiResponse<PagedResult<SyncRunRow>>.Ok(new PagedResult<SyncRunRow>([], 0)));
        }

        var total = await db.Database
            .SqlQuery<long>(LegacyMirrorSql.SyncRunsCount(from.Value, to.Value, jobKey, status))
            .SingleAsync(ct);
        var items = await db.Database
            .SqlQuery<SyncRunRow>(LegacyMirrorSql.SyncRuns(from.Value, to.Value, jobKey, status, (page - 1) * pageSize, pageSize))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<SyncRunRow>>.Ok(new(items, (int)total)));
    }

    private static async Task<IResult> RunsSummaryAsync(
        XsBigDataDbContext db, CancellationToken ct, int days = 30)
    {
        // 摘要窗口默认 30 天,上限 366 天
        days = Math.Clamp(days, 1, 366);
        if (!LegacyMirrorEnsure.IsQuarantineReady)
        {
            return Results.Ok(ApiResponse<IReadOnlyList<RunsSummaryRow>>.Ok([]));
        }

        var to = Infrastructure.BeijingClock.Now;
        var rows = await db.Database
            .SqlQuery<RunsSummaryRow>(LegacyMirrorSql.RunsSummary(to.AddDays(-days), to))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<RunsSummaryRow>>.Ok(rows));
    }
}
