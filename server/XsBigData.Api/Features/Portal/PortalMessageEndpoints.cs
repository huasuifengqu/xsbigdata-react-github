using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户咨询留言接口(P4,方案 §五-⑥):用户线程(读即标记已读/追加消息);
/// 专家回复(门户 level=Expert,沿老门户"咨询回复"页形态;不暴露咨询人手机号)。
/// </summary>
public static class PortalMessageEndpoints
{
    public static IEndpointRouteBuilder MapPortalMessageEndpoints(this IEndpointRouteBuilder app)
    {
        var mine = app.MapGroup("/api/portal/my/messages")
            .RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = PortalAuth.SchemeName })
            .RequireRateLimiting(PortalRateLimiter.WritePolicyName);
        mine.MapGet("/", GetThreadAsync)
            .ProducesEnvelope<IReadOnlyList<MessageItem>>();
        mine.MapPost("/", AppendUserMessageAsync)
            .ProducesEnvelope()
            .AddIdempotencyKey();

        var expert = app.MapGroup("/api/portal/expert/messages")
            .RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = PortalAuth.SchemeName })
            .RequireRateLimiting(PortalRateLimiter.WritePolicyName);
        expert.MapGet("/threads", ExpertThreadsAsync)
            .ProducesEnvelope<IReadOnlyList<ExpertThreadItem>>();
        expert.MapGet("/{userId:int}", ExpertThreadAsync)
            .ProducesEnvelope<IReadOnlyList<MessageItem>>();
        expert.MapPost("/{userId:int}", ExpertReplyAsync)
            .ProducesEnvelope();
        return app;
    }

    /// <summary>消息行(线程页按时间正序渲染;发送人决定左右侧)。</summary>
    public sealed record MessageItem(int Id, PortalMessageSender Sender, string? SenderName, string Content, DateTime CreateTime);

    /// <summary>专家端线程摘要(不含咨询人联系方式,方案 §五-⑥)。</summary>
    public sealed record ExpertThreadItem(int UserId, string? UserName, int UnreadCount, string LastContent, DateTime LastTime);

    public sealed record PortalMessageRequest([property: Required, MaxLength(2000)] string Content = null!);

    /// <summary>专家线程队列硬上限:截取最近活跃的线程,聚合输出不随用户规模无界增长。</summary>
    private const int MaxThreads = 200;

    /// <summary>灌水闸:单用户每天至多 20 条(370 条存量/年的真实节奏远低于此);拒绝文案同源插值,不硬编码第二份。</summary>
    private const int DailyMessageLimit = 20;

    /// <summary>
    /// 审查修复 2026-10-07 P-9:单线程回显条数上限(500 条)。
    /// 口径:倒序取「最近 500 条」再反转正序渲染——超限时截掉的是更早历史而非最新消息
    /// (正序直取会把最新的对话截在窗外);灌水闸 20 条/用户/日下,500 条已覆盖 25 天连续满额对话。
    /// </summary>
    private const int MaxThreadMessages = 500;

    private static int CurrentUserId(HttpContext http) =>
        int.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;

    private static async Task<IResult> GetThreadAsync(HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var userId = CurrentUserId(http);
        if (userId <= 0)
        {
            return Results.Unauthorized();
        }

        // 读即回执:客服/专家的回复标记已读(门户角标随之清零)
        await db.PortalMessages
            .Where(m => m.UserId == userId && m.Sender != PortalMessageSender.User && !m.ReadByUser)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.ReadByUser, true), ct);

        // 审查修复 2026-10-07 P-9:线程读取加界(最近 MaxThreadMessages 条,口径见常量注释)
        var items = await db.PortalMessages.AsNoTracking()
            .Where(m => m.UserId == userId)
            .OrderByDescending(m => m.CreateTime)
            .Take(MaxThreadMessages)
            .Select(m => new MessageItem(m.Id, m.Sender, m.SenderName, m.Content, m.CreateTime))
            .ToListAsync(ct);
        items.Reverse();
        return Results.Ok(ApiResponse<IReadOnlyList<MessageItem>>.Ok(items));
    }

    private static async Task<IResult> AppendUserMessageAsync(
        PortalMessageRequest req, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var userId = CurrentUserId(http);
        if (userId <= 0)
        {
            return Results.Unauthorized();
        }

        // 灌水闸:单用户每天至多 DailyMessageLimit 条
        var todayStart = Infrastructure.BeijingClock.Now.Date;
        var todayCount = await db.PortalMessages
            .CountAsync(m => m.UserId == userId && m.Sender == PortalMessageSender.User && m.CreateTime >= todayStart, ct);
        if (todayCount >= DailyMessageLimit)
        {
            // 文案带具体数值(可操作性补齐):上限从常量插值,不再硬编码第二份
            return Results.Ok(ApiResult.Fail($"今日留言已达上限({DailyMessageLimit} 条),请明日再发"));
        }

        db.PortalMessages.Add(new PortalMessage
        {
            UserId = userId,
            Sender = PortalMessageSender.User,
            Content = req.Content.Trim(),
            CreateTime = Infrastructure.BeijingClock.Now,
        });
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("已发送"));
    }

    /// <summary>专家身份兜底校验(票据 level claim + 库内双确认,回查窗口内拒审票据也能挡住)。</summary>
    private static async Task<bool> IsExpertAsync(HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        if (http.User.FindFirstValue(PortalAuth.LevelClaimType) != ((int)PortalUserLevel.Expert).ToString(CultureInfo.InvariantCulture))
        {
            return false;
        }

        return await db.PortalUsers.AsNoTracking()
            .AnyAsync(u => u.Id == CurrentUserId(http)
                && u.Level == PortalUserLevel.Expert && u.Status == PortalUserStatus.Approved, ct);
    }

    /// <summary>审计用的专家显示名(姓名优先,回落登录名;查不到返回空串)。</summary>
    private static async Task<string> LoadExpertNameAsync(XsBigDataDbContext db, int expertId, CancellationToken ct)
    {
        var name = await db.PortalUsers.AsNoTracking()
            .Where(u => u.Id == expertId)
            .Select(u => u.CustomerName ?? u.LoginName)
            .FirstOrDefaultAsync(ct);
        return name ?? string.Empty;
    }

    private static async Task<IResult> ExpertThreadsAsync(
        HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        var expertId = CurrentUserId(http);
        if (!await IsExpertAsync(http, db, ct))
        {
            return Results.Json(ApiResult.Fail("仅专家账号可用"), statusCode: StatusCodes.Status403Forbidden);
        }

        // 审查 2026-09-28(A1):线程摘要含全站咨询人姓名与内容尾段,批量读取落审计可溯源——
        // 此前仅回复记审计,整库线程被拉走无痕
        audit.Enqueue(expertId, await LoadExpertNameAsync(db, expertId, ct), "门户咨询查看", "查看了咨询线程列表");

        // 审查 2026-09-08 A-15:不再全表物化 + O(n²) 计数——
        // ① GroupBy 聚合出线程摘要(未读数/最后动态,SQL 侧完成);② 最新消息用 NOT EXISTS 反连接取回;
        // ③ 只回最近活跃的线程,聚合输出有界
        var summaries = await db.PortalMessages.AsNoTracking()
            .GroupBy(m => m.UserId)
            .Select(g => new
            {
                UserId = g.Key,
                Unread = g.Sum(m => m.Sender == PortalMessageSender.User && !m.ReadByStaff ? 1 : 0),
                LastTime = g.Max(m => m.CreateTime),
            })
            .OrderByDescending(x => x.LastTime)
            .Take(MaxThreads)
            .ToListAsync(ct);
        if (summaries.Count == 0)
        {
            return Results.Ok(ApiResponse<IReadOnlyList<ExpertThreadItem>>.Ok([]));
        }

        var userIds = summaries.Select(x => x.UserId).ToList();
        // 审查 2026-09-08 A-14:NOT EXISTS 反连接取每线程最新消息,不再拼巨型 IN(id 列表)
        // 安全审查 P3(2026-09-12):相关子查询按 userIds 收窄到当前页线程——原全表反连接
        // 对每个用户线程都执行,与 PortalAdminMessageEndpoints 的收窄口径对齐
        var lastRows = await db.PortalMessages.AsNoTracking()
            .Where(m => userIds.Contains(m.UserId)
                && !db.PortalMessages.Any(x => x.UserId == m.UserId && x.CreateTime > m.CreateTime))
            .Select(m => new { m.UserId, m.Content, m.CreateTime })
            .ToListAsync(ct);
        var lastMap = lastRows
            .GroupBy(x => x.UserId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.CreateTime).First().Content);
        var names = await db.PortalUsers.AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, Name = u.CustomerName ?? u.LoginName })
            .ToListAsync(ct);
        var nameMap = names.ToDictionary(x => x.Id, x => x.Name);

        var items = summaries
            .Select(x => new ExpertThreadItem(
                x.UserId,
                nameMap.GetValueOrDefault(x.UserId),
                x.Unread,
                lastMap.GetValueOrDefault(x.UserId, string.Empty),
                x.LastTime))
            .ToList();
        return Results.Ok(ApiResponse<IReadOnlyList<ExpertThreadItem>>.Ok(items));
    }

    private static async Task<IResult> ExpertThreadAsync(
        int userId, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        var expertId = CurrentUserId(http);
        if (!await IsExpertAsync(http, db, ct))
        {
            return Results.Json(ApiResult.Fail("仅专家账号可用"), statusCode: StatusCodes.Status403Forbidden);
        }

        // 审查 2026-09-28(A1):单线程完整内容读取落审计(与列表/回复同口径)
        audit.Enqueue(expertId, await LoadExpertNameAsync(db, expertId, ct),
            "门户咨询查看", $"查看了咨询线程(用户:{userId})");

        // 审查修复 2026-10-07 P-9:线程读取加界(最近 MaxThreadMessages 条,口径见常量注释)
        var items = await db.PortalMessages.AsNoTracking()
            .Where(m => m.UserId == userId)
            .OrderByDescending(m => m.CreateTime)
            .Take(MaxThreadMessages)
            .Select(m => new MessageItem(m.Id, m.Sender, m.SenderName, m.Content, m.CreateTime))
            .ToListAsync(ct);
        items.Reverse();
        return Results.Ok(ApiResponse<IReadOnlyList<MessageItem>>.Ok(items));
    }

    private static async Task<IResult> ExpertReplyAsync(
        int userId, PortalMessageRequest req, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        if (!await IsExpertAsync(http, db, ct))
        {
            return Results.Json(ApiResult.Fail("仅专家账号可用"), statusCode: StatusCodes.Status403Forbidden);
        }

        var expertId = CurrentUserId(http);
        var expert = await db.PortalUsers.AsNoTracking().FirstOrDefaultAsync(u => u.Id == expertId, ct);
        var exists = await db.PortalUsers.AsNoTracking().AnyAsync(u => u.Id == userId, ct);
        if (!exists)
        {
            return Results.Json(ApiResult.Fail("咨询人不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        db.PortalMessages.Add(new PortalMessage
        {
            UserId = userId,
            Sender = PortalMessageSender.Expert,
            SenderName = expert?.CustomerName ?? "专家",
            Content = req.Content.Trim(),
            CreateTime = Infrastructure.BeijingClock.Now,
        });
        audit.Enqueue(expertId, expert?.CustomerName ?? expert?.LoginName ?? string.Empty,
            "门户咨询回复", $"回复了咨询线程(用户:{userId})");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("已回复"));
    }
}
