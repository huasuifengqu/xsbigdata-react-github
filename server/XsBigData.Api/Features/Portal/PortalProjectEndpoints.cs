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
/// 门户项目申报接口(P4,方案 §五-④,与管理端 OA 项目域合流共用表):
/// 匿名公示列表/详情(仅 Active);登录后提交申报/我的申报(可撤回)/我的验收(仅读)。
/// </summary>
public static class PortalProjectEndpoints
{
    public static IEndpointRouteBuilder MapPortalProjectEndpoints(this IEndpointRouteBuilder app)
    {
        var pub = app.MapGroup("/api/portal/projects")
            .RequireAuthorization(PortalAuth.UserPolicy)
            .RequireRateLimiting(PortalRateLimiter.PolicyName);
        pub.MapGet("/", PublicListAsync)
            .ProducesEnvelope<PagedResult<PublicityListItem>>();
        pub.MapGet("/{id:int}", PublicDetailAsync)
            .ProducesEnvelope<PublicityDetailItem>();

        var mine = app.MapGroup("/api/portal/my/projects")
            .RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = PortalAuth.SchemeName })
            .RequireRateLimiting(PortalRateLimiter.WritePolicyName);
        mine.MapGet("/applies", MyAppliesAsync)
            .ProducesEnvelope<PagedResult<MyApplyItem>>();
        mine.MapPost("/applies", SubmitApplyAsync)
            .ProducesEnvelope<int>()
            .AddIdempotencyKey();
        mine.MapPost("/applies/{id:int}/withdraw", WithdrawApplyAsync)
            .ProducesEnvelope();
        mine.MapGet("/acceptances", MyAcceptancesAsync)
            .ProducesEnvelope<IReadOnlyList<MyAcceptanceItem>>();
        return app;
    }

    /// <summary>公示列表项(匿名可见的"可申报项目")。</summary>
    public sealed record PublicityListItem(
        int Id, string Title, string? Author, string? Digest, string? CoverImage,
        DateTime? StartDate, DateTime? EndDate, DateTime CreateTime);

    /// <summary>公示详情(正文为服务端消毒后的 HTML)。</summary>
    public sealed record PublicityDetailItem(
        int Id, string Title, string? Author, string? Digest, string ContentHtml,
        string? CoverImage, string? SourceUrl, DateTime? StartDate, DateTime? EndDate, DateTime CreateTime);

    /// <summary>我的申报项(含关联验收结果;无验收时 Acceptance 为 null)。</summary>
    public sealed record MyApplyItem(
        int Id, int PublicityId, string PublicityTitle, string Title, PortalProjectItemStatus Status,
        string? RejectReason, string? AcceptanceDigest, bool? AcceptancePassed, DateTime? AcceptanceTime, DateTime CreateTime);

    public sealed record MyAcceptanceItem(
        int Id, int ApplyId, string ApplyTitle, string PublicityTitle, string Digest, bool Passed, DateTime CreateTime);

    public sealed record PortalApplyRequest(
        [property: Required, Range(1, int.MaxValue)] int PublicityId,
        [property: Required, MinLength(5), MaxLength(100)] string Title = null!,
        [property: MaxLength(2000)] string? Digest = null,
        [property: MaxLength(4000)] string? Attachments = null);

    /// <summary>公示列表。scope=active(默认)仅进行中(申报通道开放);scope=all 含已结束——
    /// 公示信息存档可查,首页"项目公示"页签用。</summary>
    private static async Task<IResult> PublicListAsync(
        XsBigDataDbContext db, int page = 1, int pageSize = 10, string? scope = null, CancellationToken ct = default)
    {
        // 安全审查 P4:page 上界封顶,消除超大偏移 Skip
        page = Math.Clamp(page, 1, Paging.MaxPortalPage);
        pageSize = Math.Clamp(pageSize, 1, 50);
        var includeInactive = scope == "all";
        var query = db.PortalProjectPublicities.AsNoTracking();
        if (!includeInactive)
        {
            query = query.Where(p => p.Active);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(p => p.CreateTime)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(p => new PublicityListItem(
                p.Id, p.Title, p.Author, p.Digest, p.CoverImage, p.StartDate, p.EndDate, p.CreateTime))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<PublicityListItem>>.Ok(new PagedResult<PublicityListItem>(items, total)));
    }

    /// <summary>公示详情:不限制 Active——公示存档永久可查(能否申报由提交接口另行校验 Active)。</summary>
    private static async Task<IResult> PublicDetailAsync(
        XsBigDataDbContext db, int id, PortalHtmlSanitizer sanitizer, CancellationToken ct)
    {
        var item = await db.PortalProjectPublicities.AsNoTracking()
            .Where(p => p.Id == id)
            .Select(p => new PublicityDetailItem(
                p.Id, p.Title, p.Author, p.Digest, p.ContentHtml, p.CoverImage, p.SourceUrl,
                p.StartDate, p.EndDate, p.CreateTime))
            .FirstOrDefaultAsync(ct);
        return item is null
            ? Results.Json(ApiResponse<PublicityDetailItem>.Fail("项目不存在或已结束"),
                statusCode: StatusCodes.Status404NotFound)
            // 审查 XS-SEC-03:与 PortalEndpoints.ArticleAsync 完全同口径——源表与 OA 项目域合流,
            // 写入侧不在本仓,不能假设其必然消毒;存储型 XSS 一律在出库前中和
            : Results.Ok(ApiResponse<PublicityDetailItem>.Ok(
                item with { ContentHtml = sanitizer.Sanitize(item.ContentHtml) }));
    }

    private static int CurrentUserId(HttpContext http) =>
        int.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;

    private static async Task<IResult> MyAppliesAsync(
        HttpContext http, XsBigDataDbContext db, int page = 1, int pageSize = 10, CancellationToken ct = default)
    {
        var userId = CurrentUserId(http);
        if (userId <= 0)
        {
            return Results.Unauthorized();
        }

        // 安全审查 P4:page 上界封顶,消除超大偏移 Skip
        page = Math.Clamp(page, 1, Paging.MaxPortalPage);
        pageSize = Math.Clamp(pageSize, 1, 50);
        var query = db.PortalProjectApplies.AsNoTracking().Where(a => a.UserId == userId);
        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(a => a.CreateTime)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(a => new MyApplyItem(
                a.Id, a.PublicityId, a.Publicity!.Title, a.Title, a.Status, a.RejectReason,
                a.Acceptance!.Digest, (bool?)a.Acceptance.Passed, (DateTime?)a.Acceptance.CreateTime, a.CreateTime))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<MyApplyItem>>.Ok(new PagedResult<MyApplyItem>(items, total)));
    }

    private static async Task<IResult> SubmitApplyAsync(
        PortalApplyRequest req, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var userId = CurrentUserId(http);
        if (userId <= 0)
        {
            return Results.Unauthorized();
        }

        // 审查 2026-09-19 P0-3:附件位是文档上传接口产出(/portal-files/docs/*),
        // 必须用文档校验器——误用 CheckImages 会把一切带附件申报恒定拒之门外
        if (PortalSupplyRules.CheckDocuments(req.Attachments) is { } attachmentError)
        {
            return Results.Ok(ApiResponse<int>.Fail(attachmentError));
        }

        var publicity = await db.PortalProjectPublicities.AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == req.PublicityId && p.Active, ct);
        if (publicity is null)
        {
            return Results.Ok(ApiResponse<int>.Fail("申报项目不存在或已结束"));
        }

        var now = Infrastructure.BeijingClock.Now;
        if (publicity.StartDate is { } start && now < start.Date)
        {
            return Results.Ok(ApiResponse<int>.Fail("申报尚未开始"));
        }

        if (publicity.EndDate is { } end && now > end.Date.AddDays(1))
        {
            return Results.Ok(ApiResponse<int>.Fail("申报已截止"));
        }

        // 同一公示同一用户仅一条在途申报(撤回后可重新提交)
        var duplicated = await db.PortalProjectApplies.AsNoTracking()
            .AnyAsync(a => a.PublicityId == req.PublicityId && a.UserId == userId
                && (a.Status == PortalProjectItemStatus.Pending || a.Status == PortalProjectItemStatus.Approved), ct);
        if (duplicated)
        {
            return Results.Ok(ApiResponse<int>.Fail("该项目已有在途或已通过的申报"));
        }

        var entity = new PortalProjectApply
        {
            PublicityId = req.PublicityId,
            UserId = userId,
            Title = req.Title.Trim(),
            Digest = req.Digest?.Trim(),
            Attachments = string.IsNullOrWhiteSpace(req.Attachments) ? null : req.Attachments.Trim(),
            Status = PortalProjectItemStatus.Pending,
            CreateTime = now,
            UpdateTime = now,
        };
        db.PortalProjectApplies.Add(entity);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (PgErrors.IsUniqueViolation(ex))
        {
            // 审查 M-2:AnyAsync 查重的 TOCTOU 竞态由部分唯一索引兜底
            // (ix_portal_project_applies_publicity_id_user_id WHERE status IN (1, 2)),并发提交转既有业务文案
            return Results.Ok(ApiResponse<int>.Fail("该项目已有在途或已通过的申报"));
        }
        return Results.Ok(ApiResponse<int>.Ok(entity.Id, "申报提交成功,请等待审核"));
    }

    private static async Task<IResult> WithdrawApplyAsync(
        int id, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var userId = CurrentUserId(http);
        var exists = await db.PortalProjectApplies.AsNoTracking()
            .AnyAsync(a => a.Id == id && a.UserId == userId, ct);
        if (!exists)
        {
            return Results.Json(ApiResult.Fail("申报不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        // 审查 2026-09-08 A-8:条件更新把"仅审核中可撤回"下推到 WHERE,并发下不会覆盖已审核状态
        // 审查 XS-SEC-11:UPDATE 自身复带归属谓词,消除"先查归属后更新"的 TOCTOU 残留
        var updated = await db.PortalProjectApplies
            .Where(a => a.Id == id && a.UserId == userId && a.Status == PortalProjectItemStatus.Pending)
            .ExecuteUpdateAsync(s => s
                .SetProperty(a => a.Status, PortalProjectItemStatus.Withdrawn)
                .SetProperty(a => a.UpdateTime, Infrastructure.BeijingClock.Now), ct);
        if (updated == 0)
        {
            return Results.Ok(ApiResult.Fail("仅审核中的申报可撤回"));
        }

        return Results.Ok(ApiResult.Ok("已撤回"));
    }

    private static async Task<IResult> MyAcceptancesAsync(
        HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var userId = CurrentUserId(http);
        if (userId <= 0)
        {
            return Results.Unauthorized();
        }

        var items = await db.PortalProjectAcceptances.AsNoTracking()
            .Where(c => c.UserId == userId)
            .OrderByDescending(c => c.CreateTime)
            .Select(c => new MyAcceptanceItem(
                c.Id, c.ApplyId, c.Apply!.Title, c.Apply.Publicity!.Title, c.Digest, c.Passed, c.CreateTime))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<MyAcceptanceItem>>.Ok(items));
    }
}
