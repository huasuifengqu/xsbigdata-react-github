using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Audit;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Audit;

/// <summary>审计日志查询(写入侧在各业务切片经 AuditService 落库)。</summary>
public static class AuditEndpoints
{
    public static IEndpointRouteBuilder MapAuditEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/audit-logs", ListAsync)
            .RequirePermission(AppPermissions.AuditList)
            .WithTags("审计日志")
            .ProducesEnvelope<PagedResult<AuditRow>>();

        return app;
    }

    public sealed record AuditRow(
        long Id, int OperatorId, string OperatorName, string EventType, string Content,
        string? ClientIp, DateTime CreateTime);

    /// <summary>缺省时间窗(天):安全审查 P2(2026-09-12)——审计表只增不减,缺省不再全表扫描。</summary>
    private const int DefaultQueryDays = 30;

    /// <summary>深分页上限(偏移行数):超过即要求收窄条件。</summary>
    private const int MaxOffsetRows = 10_000;

    private static async Task<IResult> ListAsync(
        XsBigDataDbContext db, CancellationToken ct,
        int page = 1, int pageSize = QueryLimits.PageSizeMedium,
        string? eventType = null, string? keyword = null,
        DateTime? start = null, DateTime? end = null)
    {
        Paging.Clamp(ref page, ref pageSize);
        // 安全审查 P2(2026-09-12):缺省时间窗兜底 30 天——审计表只增不减,缺省全表
        // Count+Skip/Take 会跨全部历史(keyword 还是 text 顺序扫描);更早的审计显式传 start
        if (!start.HasValue)
        {
            start = Infrastructure.BeijingClock.Now.AddDays(-DefaultQueryDays);
        }

        if ((long)(page - 1) * pageSize > MaxOffsetRows)
        {
            return Results.Ok(ApiResponse<object>.Fail("页码过深,请缩小时间范围或增加筛选条件后查询"));
        }

        var query = db.AuditLogs.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(eventType))
        {
            query = query.Where(l => l.EventType == eventType);
        }

        if (!string.IsNullOrWhiteSpace(keyword))
        {
            query = query.Where(l => EF.Functions.Like(l.OperatorName, LikeEscape.ContainsPattern(keyword), @"\")
                || EF.Functions.Like(l.Content, LikeEscape.ContainsPattern(keyword), @"\"));
        }

        if (start is { } s)
        {
            query = query.Where(l => l.CreateTime >= s);
        }

        if (end is { } e)
        {
            query = query.Where(l => l.CreateTime < e);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(l => l.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(l => new AuditRow(l.Id, l.OperatorId, l.OperatorName, l.EventType, l.Content, l.ClientIp, l.CreateTime))
            .ToListAsync(ct);

        return Results.Ok(ApiResponse<PagedResult<AuditRow>>.Ok(new PagedResult<AuditRow>(items, total)));
    }
}
