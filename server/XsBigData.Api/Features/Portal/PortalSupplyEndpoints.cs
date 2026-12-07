using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户供需接口(P3,方案 §五-③):公开列表/详情先审后显(只出 Published);
/// 发布/我的/撤销/修改/删除走 XS.Portal 方案授权。联系方式为发布者自愿公开字段。
/// 修改/删除仅限非公开态(审核拒绝/已撤销):公开态须先撤销,杜绝绕过先审后显;
/// 被拒信息修改后重置为待审核重新走审核队列。
/// </summary>
public static class PortalSupplyEndpoints
{
    /// <summary>单账号在途信息硬上限:防灌水;拒绝文案同源插值,不硬编码第二份。</summary>
    private const int ActiveSupplyLimit = 20;
    internal static string SupplyLimitMessage =>
        $"在途信息已达上限({ActiveSupplyLimit} 条),请先撤销部分后再发布";

    public static IEndpointRouteBuilder MapPortalSupplyEndpoints(this IEndpointRouteBuilder app)
    {
        var pub = app.MapGroup("/api/portal/supply-demands")
            .RequireAuthorization(PortalAuth.UserPolicy)
            .RequireRateLimiting(PortalRateLimiter.PolicyName);
        pub.MapGet("/", ListAsync)
            .ProducesEnvelope<PagedResult<SupplyListItem>>();
        pub.MapGet("/{id:int}", DetailAsync)
            .ProducesEnvelope<SupplyListItem>();

        var mine = app.MapGroup("/api/portal/my/supply-demands")
            .RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = PortalAuth.SchemeName })
            .RequireRateLimiting(PortalRateLimiter.WritePolicyName);
        mine.MapGet("/", MyListAsync)
            .ProducesEnvelope<PagedResult<MySupplyItem>>();
        mine.MapPost("/", PublishAsync)
            .ProducesEnvelope<int>()
            .AddIdempotencyKey(atomic: true);
        mine.MapGet("/{id:int}", MyDetailAsync)
            .ProducesEnvelope<MySupplyDetail>();
        mine.MapPut("/{id:int}", UpdateAsync)
            .ProducesEnvelope();
        mine.MapDelete("/{id:int}", DeleteAsync)
            .ProducesEnvelope();
        mine.MapPost("/{id:int}/withdraw", WithdrawAsync)
            .ProducesEnvelope();
        return app;
    }

    /// <summary>公开列表项(不含审核字段;联系方式发布者自愿公开)。</summary>
    public sealed record SupplyListItem(
        int Id, PortalSupplyCategory Category, string Title, string Content,
        string? ContactName, string ContactPhone, string? Images, DateTime CreateTime);

    /// <summary>我的列表项(含状态与拒绝原因)。</summary>
    public sealed record MySupplyItem(
        int Id, PortalSupplyCategory Category, string Title, PortalSupplyStatus Status,
        string? RejectReason, DateTime CreateTime);

    private static async Task<IResult> ListAsync(
        XsBigDataDbContext db, PortalSupplyCategory? category, int page = 1, int pageSize = 12, CancellationToken ct = default)
    {
        // 安全审查 P4:page 上界封顶,消除超大偏移 Skip
        page = Math.Clamp(page, 1, Paging.MaxPortalPage);
        pageSize = Math.Clamp(pageSize, 1, 50);

        var query = db.PortalSupplyDemands.AsNoTracking().Where(s => s.Status == PortalSupplyStatus.Published);
        if (category.HasValue)
        {
            query = query.Where(s => s.Category == category.Value);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(s => s.CreateTime)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(s => new SupplyListItem(
                s.Id, s.Category, s.Title, s.Content, s.ContactName, s.ContactPhone, s.Images, s.CreateTime))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<SupplyListItem>>.Ok(new PagedResult<SupplyListItem>(items, total)));
    }

    private static async Task<IResult> DetailAsync(XsBigDataDbContext db, int id, CancellationToken ct)
    {
        var item = await db.PortalSupplyDemands.AsNoTracking()
            .Where(s => s.Id == id && s.Status == PortalSupplyStatus.Published)
            .Select(s => new SupplyListItem(
                s.Id, s.Category, s.Title, s.Content, s.ContactName, s.ContactPhone, s.Images, s.CreateTime))
            .FirstOrDefaultAsync(ct);
        return item is null
            ? Results.Json(ApiResponse<SupplyListItem>.Fail("信息不存在或已下架"), statusCode: StatusCodes.Status404NotFound)
            : Results.Ok(ApiResponse<SupplyListItem>.Ok(item));
    }

    private static int CurrentUserId(HttpContext http) =>
        int.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;

    private static async Task<IResult> MyListAsync(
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
        var query = db.PortalSupplyDemands.AsNoTracking().Where(s => s.UserId == userId);
        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(s => s.CreateTime)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(s => new MySupplyItem(s.Id, s.Category, s.Title, s.Status, s.RejectReason, s.CreateTime))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<MySupplyItem>>.Ok(new PagedResult<MySupplyItem>(items, total)));
    }

    private static async Task<IResult> PublishAsync(
        PortalSupplyPublishRequest req, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var userId = CurrentUserId(http);
        if (userId <= 0)
        {
            return Results.Unauthorized();
        }

        // 带幂等键的请求由中间件提交；兼容不带键的客户端，额度仍在同一事务中受保护。
        await using var transaction = db.Database.CurrentTransaction is null
            ? await db.Database.BeginTransactionAsync(ct)
            : null;
        if (await LockAccountAsync(db, userId, ct) != PortalUserStatus.Approved)
        {
            return Results.Json(ApiResponse<int>.Fail("账号状态异常,请重新登录"), statusCode: StatusCodes.Status401Unauthorized);
        }

        if (PortalSupplyRules.CheckImages(req.Images) is { } imageError)
        {
            return Results.Ok(ApiResponse<int>.Fail(imageError));
        }

        if (await AtSupplyLimitAsync(db, userId, ct))
        {
            return Results.Ok(ApiResponse<int>.Fail(SupplyLimitMessage));
        }

        var now = Infrastructure.BeijingClock.Now;
        var entity = new PortalSupplyDemand
        {
            UserId = userId,
            Category = req.Category,
            Title = req.Title.Trim(),
            Content = req.Content.Trim(),
            ContactName = string.IsNullOrWhiteSpace(req.ContactName) ? null : req.ContactName.Trim(),
            ContactPhone = req.ContactPhone.Trim(),
            Images = string.IsNullOrWhiteSpace(req.Images) ? null : req.Images.Trim(),
            Status = PortalSupplyStatus.PendingReview,
            CreateTime = now,
            UpdateTime = now,
        };
        db.PortalSupplyDemands.Add(entity);
        await db.SaveChangesAsync(ct);
        if (transaction is not null)
            await transaction.CommitAsync(ct);
        return Results.Ok(ApiResponse<int>.Ok(entity.Id, "发布成功,审核通过后公开展示"));
    }

    internal static async Task<PortalUserStatus?> LockAccountAsync(
        XsBigDataDbContext db, int userId, CancellationToken ct)
    {
        // 每个账号独立串行。NO KEY UPDATE 允许其它请求通过外键引用该账号。
        var statuses = await db.Database.SqlQuery<int>($"""
            SELECT status AS "Value" FROM portal_users WHERE id = {userId} FOR NO KEY UPDATE
            """).ToListAsync(ct);
        return statuses.Count == 0 ? null : (PortalUserStatus)statuses[0];
    }

    internal static async Task<bool> AtSupplyLimitAsync(XsBigDataDbContext db, int userId, CancellationToken ct) =>
        await db.PortalSupplyDemands
            .CountAsync(s => s.UserId == userId && s.Status != PortalSupplyStatus.Withdrawn, ct) >= ActiveSupplyLimit;

    /// <summary>我的供需详情(属主视角,任意状态可见;含拒绝原因)。</summary>
    public sealed record MySupplyDetail(
        int Id, PortalSupplyCategory Category, string Title, string Content,
        string? ContactName, string ContactPhone, string? Images,
        PortalSupplyStatus Status, string? RejectReason, DateTime CreateTime, DateTime UpdateTime);

    private static async Task<IResult> MyDetailAsync(
        int id, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var userId = CurrentUserId(http);
        var item = await db.PortalSupplyDemands.AsNoTracking()
            .Where(s => s.Id == id && s.UserId == userId)
            .Select(s => new MySupplyDetail(
                s.Id, s.Category, s.Title, s.Content, s.ContactName, s.ContactPhone, s.Images,
                s.Status, s.RejectReason, s.CreateTime, s.UpdateTime))
            .FirstOrDefaultAsync(ct);
        // 越权与不存在同形返回(沿本文件撤销端点口径)
        return item is null
            ? Results.Json(ApiResponse<MySupplyDetail>.Fail("信息不存在"), statusCode: StatusCodes.Status404NotFound)
            : Results.Ok(ApiResponse<MySupplyDetail>.Ok(item));
    }

    /// <summary>修改重投:仅限非公开态(审核拒绝/已撤销);更新后重置为待审核,拒绝原因清空。</summary>
    private static async Task<IResult> UpdateAsync(
        int id, PortalSupplyPublishRequest req, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var userId = CurrentUserId(http);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await LockAccountAsync(db, userId, ct);
        var entity = await db.PortalSupplyDemands.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (entity is null || entity.UserId != userId)
        {
            return Results.Json(ApiResult.Fail("信息不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        if (entity.Status is not (PortalSupplyStatus.Rejected or PortalSupplyStatus.Withdrawn))
        {
            return Results.Ok(ApiResult.Fail("该状态不支持修改(已发布信息请先撤销,待审核信息请等待审核结果)"));
        }

        if (PortalSupplyRules.CheckImages(req.Images) is { } imageError)
        {
            return Results.Ok(ApiResult.Fail(imageError));
        }

        if (entity.Status == PortalSupplyStatus.Withdrawn && await AtSupplyLimitAsync(db, userId, ct))
        {
            return Results.Ok(ApiResult.Fail(SupplyLimitMessage));
        }

        entity.Category = req.Category;
        entity.Title = req.Title.Trim();
        entity.Content = req.Content.Trim();
        entity.ContactName = string.IsNullOrWhiteSpace(req.ContactName) ? null : req.ContactName.Trim();
        entity.ContactPhone = req.ContactPhone.Trim();
        entity.Images = string.IsNullOrWhiteSpace(req.Images) ? null : req.Images.Trim();
        entity.Status = PortalSupplyStatus.PendingReview;
        entity.RejectReason = null;
        entity.UpdateTime = Infrastructure.BeijingClock.Now;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(ApiResult.Ok("已更新,重新进入审核队列"));
    }

    /// <summary>发布者可物理删除已驳回或已撤回的信息。已公开的记录须先撤回。</summary>
    private static async Task<IResult> DeleteAsync(
        int id, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var userId = CurrentUserId(http);
        var entity = await db.PortalSupplyDemands.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (entity is null || entity.UserId != userId)
        {
            return Results.Json(ApiResult.Fail("信息不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        if (entity.Status is not (PortalSupplyStatus.Rejected or PortalSupplyStatus.Withdrawn))
        {
            return Results.Ok(ApiResult.Fail("该状态不支持删除(已发布信息请先撤销)"));
        }

        db.PortalSupplyDemands.Remove(entity);
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("已删除"));
    }

    private static async Task<IResult> WithdrawAsync(
        int id, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var userId = CurrentUserId(http);
        var entity = await db.PortalSupplyDemands.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id, ct);
        // 越权与不存在同形返回(沿阀门控制端点口径)
        if (entity is null || entity.UserId != userId)
        {
            return Results.Json(ApiResult.Fail("信息不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        if (entity.Status is PortalSupplyStatus.Withdrawn)
        {
            return Results.Ok(ApiResult.Ok());
        }

        // 审查 2026-09-28:撤销走条件更新(读到的状态作 WHERE 谓词,模式同
        // PortalAdminProjectEndpoints.ReviewApplyAsync)——与审核端点并发时后提交者不再静默覆盖
        // 先提交的审核结果(如审核刚改为已发布,撤销不应抹掉该状态),行数 0 即回 409
        var updated = await db.PortalSupplyDemands
            .Where(s => s.Id == id && s.Status == entity.Status)
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.Status, PortalSupplyStatus.Withdrawn)
                .SetProperty(x => x.UpdateTime, Infrastructure.BeijingClock.Now), ct);
        if (updated == 0)
        {
            return Results.Json(ApiResult.Fail("状态已变更,请刷新后重试"),
                statusCode: StatusCodes.Status409Conflict);
        }

        return Results.Ok(ApiResult.Ok("已撤销"));
    }
}
