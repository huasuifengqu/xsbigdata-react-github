using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户留言管理端接口(P4,前后台一体过闸——方案 §三-2):
/// 未读线程队列 + 线程消息(打开即回执) + 客服回复。专家端回复走门户 /api/portal/expert/messages。
/// 权限码 portalMessage:manage。
/// </summary>
public static class PortalAdminMessageEndpoints
{
    public static IEndpointRouteBuilder MapPortalAdminMessageEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/portal-admin/messages").RequireAuthorization()
            .RequirePermission(AppPermissions.PortalMessageManage);
        group.MapGet("/threads", ThreadsAsync)
            .ProducesEnvelope<IReadOnlyList<PortalThreadRow>>();
        group.MapGet("/{userId:int}", ThreadAsync)
            .ProducesEnvelope<IReadOnlyList<PortalMessageRow>>();
        group.MapPost("/{userId:int}", ReplyAsync)
            .ProducesEnvelope();
        return app;
    }

    /// <summary>线程队列行(最新消息在前;unread>0 = 需要处理)。</summary>
    public sealed record PortalThreadRow(
        int UserId, string LoginName, string? CustomerName, int Unread, string LastContent, DateTime LastTime);

    /// <summary>线程聚合摘要(GroupBy 聚合下推 SQL;契约测试按 SQL 形状钉住 LIMIT)。
    /// 用 init 属性而非构造参数:EF 无法翻译 GroupBy 投影上的参数化构造绑定。</summary>
    public sealed record PortalThreadSummary
    {
        public int UserId { get; init; }
        public int Unread { get; init; }
        public DateTime LastTime { get; init; }
    }

    /// <summary>消息行。</summary>
    public sealed record PortalMessageRow(int Id, int Sender, string? SenderName, string Content, DateTime CreateTime);

    public sealed record PortalReplyRequest([property: Required, MaxLength(2000)] string Content = null!);

    /// <summary>线程队列硬上限:聚合随留言总量双线性膨胀,截取最近活跃的线程(runaway 防线)。</summary>
    internal const int MaxThreads = 200;

    /// <summary>
    /// 审查修复 2026-10-07 P-9:单线程回显条数上限(500 条)。
    /// 口径:倒序取「最近 500 条」再反转正序渲染——超限时截掉的是更早历史而非最新消息
    /// (正序直取会把最新的对话截在窗外);灌水闸 20 条/用户/日下,500 条已覆盖 25 天连续满额对话。
    /// </summary>
    private const int MaxThreadMessages = 500;

    /// <summary>
    /// 线程摘要查询:GroupBy 聚合出未读数/最后动态,unreadOnly 过滤与 Take 都在 SQL 侧完成,
    /// 输出按最近动态倒序且有界。过滤用条件组合(不用 `!unreadOnly ||` 常量或运算——
    /// EF 无法翻译 GroupBy 投影上的聚合谓词常量形态)。
    /// </summary>
    internal static IQueryable<PortalThreadSummary> ThreadSummaries(XsBigDataDbContext db, bool unreadOnly)
    {
        var summaries = db.PortalMessages.AsNoTracking()
            .GroupBy(m => m.UserId)
            .Select(g => new PortalThreadSummary
            {
                UserId = g.Key,
                Unread = g.Sum(m => m.Sender == PortalMessageSender.User && !m.ReadByStaff ? 1 : 0),
                LastTime = g.Max(m => m.CreateTime),
            });
        if (unreadOnly)
        {
            summaries = summaries.Where(x => x.Unread > 0);
        }

        return summaries.OrderByDescending(x => x.LastTime).Take(MaxThreads);
    }

    private static (int Id, string Name) CurrentAdmin(HttpContext http)
    {
        var id = int.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var i) ? i : 0;
        return (id, http.User.FindFirstValue(ClaimTypes.Name) ?? string.Empty);
    }

    private static async Task<IResult> ThreadsAsync(
        HttpContext http, XsBigDataDbContext db, bool unreadOnly = false, CancellationToken ct = default)
    {
        // 审查 2026-09-08 A-15(与管理端同款):GroupBy 聚合出摘要,SQL 侧完成
        var summaries = await ThreadSummaries(db, unreadOnly).ToListAsync(ct);
        if (summaries.Count == 0)
        {
            return Results.Ok(ApiResponse<IReadOnlyList<PortalThreadRow>>.Ok([]));
        }

        var userIds = summaries.Select(x => x.UserId).ToList();
        var lastRows = await db.PortalMessages.AsNoTracking()
            .Where(m => userIds.Contains(m.UserId)
                && !db.PortalMessages.Any(x => x.UserId == m.UserId && x.CreateTime > m.CreateTime))
            .Select(m => new { m.UserId, m.Content, m.CreateTime })
            .ToListAsync(ct);
        var lastMap = lastRows
            .GroupBy(x => x.UserId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.CreateTime).First().Content);
        var users = await db.PortalUsers.AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.LoginName, u.CustomerName })
            .ToListAsync(ct);
        var userMap = users.ToDictionary(x => x.Id, x => (Login: x.LoginName, x.CustomerName));

        var items = summaries
            .Select(x => new PortalThreadRow(
                x.UserId,
                userMap.GetValueOrDefault(x.UserId).Login,
                userMap.GetValueOrDefault(x.UserId).CustomerName,
                x.Unread,
                lastMap.GetValueOrDefault(x.UserId, string.Empty),
                x.LastTime))
            .ToList();
        return Results.Ok(ApiResponse<IReadOnlyList<PortalThreadRow>>.Ok(items));
    }

    private static async Task<IResult> ThreadAsync(
        int userId, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        // 打开线程即回执:用户消息标记已处理
        await db.PortalMessages
            .Where(m => m.UserId == userId && m.Sender == PortalMessageSender.User && !m.ReadByStaff)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.ReadByStaff, true), ct);

        // 审查修复 2026-10-07 P-9:线程读取加界(最近 MaxThreadMessages 条,口径见常量注释)
        var items = await db.PortalMessages.AsNoTracking()
            .Where(m => m.UserId == userId)
            .OrderByDescending(m => m.CreateTime)
            .Take(MaxThreadMessages)
            .Select(m => new PortalMessageRow(m.Id, (int)m.Sender, m.SenderName, m.Content, m.CreateTime))
            .ToListAsync(ct);
        items.Reverse();
        return Results.Ok(ApiResponse<IReadOnlyList<PortalMessageRow>>.Ok(items));
    }

    private static async Task<IResult> ReplyAsync(
        int userId, PortalReplyRequest req, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        var exists = await db.PortalUsers.AsNoTracking().AnyAsync(u => u.Id == userId, ct);
        if (!exists)
        {
            return Results.Json(ApiResult.Fail("咨询人不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        var (adminId, adminName) = CurrentAdmin(http);
        db.PortalMessages.Add(new PortalMessage
        {
            UserId = userId,
            Sender = PortalMessageSender.Staff,
            SenderName = adminName,
            Content = req.Content.Trim(),
            CreateTime = Infrastructure.BeijingClock.Now,
        });
        audit.Enqueue(adminId, adminName, "门户留言回复", $"回复了咨询线程(用户:{userId})");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("已回复"));
    }
}
