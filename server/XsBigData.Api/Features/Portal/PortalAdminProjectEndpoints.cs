using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户项目管理端接口(P4,与管理端 OA 项目域合流):申报审核 / 公示管理(直发直控) / 验收录入。
/// 权限码 portalApply:audit / portalPublicity:manage / portalAcceptance:manage。
/// </summary>
public static class PortalAdminProjectEndpoints
{
    public static IEndpointRouteBuilder MapPortalAdminProjectEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/portal-admin").RequireAuthorization();
        var applies = group.MapGroup("/project-applies").RequirePermission(AppPermissions.PortalApplyAudit);
        applies.MapGet("/", ListAppliesAsync)
            .ProducesEnvelope<PagedResult<PortalApplyRow>>();
        applies.MapPost("/{id:int}/review", ReviewApplyAsync)
            .ProducesEnvelope();

        var publicities = group.MapGroup("/project-publicities").RequirePermission(AppPermissions.PortalPublicityManage);
        publicities.MapGet("/", ListPublicitiesAsync)
            .ProducesEnvelope<PagedResult<PortalPublicityRow>>();
        publicities.MapGet("/{id:int}", GetPublicityAsync)
            .ProducesEnvelope<PortalPublicityDetail>();
        publicities.MapPost("/", CreatePublicityAsync)
            .ProducesEnvelope<int>();
        publicities.MapPut("/{id:int}", UpdatePublicityAsync)
            .ProducesEnvelope();
        publicities.MapPost("/{id:int}/toggle", TogglePublicityAsync)
            .ProducesEnvelope();

        var acceptances = group.MapGroup("/project-acceptances").RequirePermission(AppPermissions.PortalAcceptanceManage);
        acceptances.MapGet("/", ListAcceptancesAsync)
            .ProducesEnvelope<PagedResult<PortalAcceptanceRow>>();
        acceptances.MapPost("/", CreateAcceptanceAsync)
            .ProducesEnvelope<int>();
        return app;
    }

    /// <summary>申报审核行。</summary>
    public sealed record PortalApplyRow(
        int Id, string PublicityTitle, string LoginName, string? CustomerName, string Title,
        string? Digest, string? Attachments, PortalProjectItemStatus Status, string? RejectReason, DateTime CreateTime);

    /// <summary>公示管理行。</summary>
    public sealed record PortalPublicityRow(
        int Id, string Title, string? Author, string? Digest, string? CoverImage, string? SourceUrl,
        bool Active, DateTime? StartDate, DateTime? EndDate, DateTime CreateTime);

    /// <summary>公示保存请求(Content 为纯文本,服务端转义成 HTML 落库)。</summary>
    public sealed record PortalPublicitySaveRequest(
        [property: Required, MaxLength(100)] string Title = null!,
        [property: Required, MaxLength(20000)] string Content = null!,
        [property: MaxLength(50)] string? Author = null,
        [property: MaxLength(200)] string? Digest = null,
        [property: MaxLength(200)] string? CoverImage = null,
        [property: MaxLength(256), Url] string? SourceUrl = null,
        DateTime? StartDate = null,
        DateTime? EndDate = null);

    /// <summary>验收行。</summary>
    public sealed record PortalAcceptanceRow(
        int Id, int ApplyId, string ApplyTitle, string LoginName, string Digest, bool Passed, DateTime CreateTime);

    /// <summary>验收录入请求(一申报仅一条;仅可对已通过的申报录入)。</summary>
    public sealed record PortalAcceptanceCreateRequest(
        [property: Required, Range(1, int.MaxValue)] int ApplyId,
        [property: Required, MaxLength(2000)] string Digest = null!,
        bool Passed = false);

    /// <summary>审核请求(拒绝必须填原因,回传申报人)。</summary>
    public sealed record PortalApplyReviewRequest(bool Approve, [property: MaxLength(200)] string? Reason = null);

    private static (int Id, string Name) CurrentAdmin(HttpContext http)
    {
        var id = int.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var i) ? i : 0;
        return (id, http.User.FindFirstValue(ClaimTypes.Name) ?? string.Empty);
    }

    private static async Task<IResult> ListAppliesAsync(
        XsBigDataDbContext db, PortalProjectItemStatus? status, int page = 1, int pageSize = 15, CancellationToken ct = default)
    {
        // 安全审查 P4:page 上界封顶,消除超大偏移 Skip
        page = Math.Clamp(page, 1, Paging.MaxPortalPage);
        pageSize = Math.Clamp(pageSize, 1, 50);
        var query = db.PortalProjectApplies.AsNoTracking();
        if (status.HasValue)
        {
            query = query.Where(a => a.Status == status.Value);
        }

        var total = await query.CountAsync(ct);
        // 审查 2026-09-08 A-20:不按枚举数值排序(新增枚举值会静默打乱队列);
        // 待审核置顶 + 时间倒序的显式确定性口径
        var items = await query
            .OrderBy(a => a.Status == PortalProjectItemStatus.Pending ? 0 : 1)
            .ThenByDescending(a => a.CreateTime)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(a => new PortalApplyRow(
                a.Id, a.Publicity!.Title, a.User!.LoginName, a.User.CustomerName, a.Title,
                a.Digest, a.Attachments, a.Status, a.RejectReason, a.CreateTime))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<PortalApplyRow>>.Ok(new PagedResult<PortalApplyRow>(items, total)));
    }

    private static async Task<IResult> ReviewApplyAsync(
        int id, PortalApplyReviewRequest req, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        var entity = await db.PortalProjectApplies.AsNoTracking().FirstOrDefaultAsync(a => a.Id == id, ct);
        if (entity is null)
        {
            return Results.Json(ApiResult.Fail("申报不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        if (!req.Approve && string.IsNullOrWhiteSpace(req.Reason))
        {
            return Results.Ok(ApiResult.Fail("驳回必须填写原因"));
        }

        // 审查 2026-09-08 A-8 申报状态机:仅"审核中/已驳回"可审——
        // 已通过再审会让已录入验收失去依据,已撤回的单据不应被判定
        if (entity.Status is not (PortalProjectItemStatus.Pending or PortalProjectItemStatus.Rejected))
        {
            return Results.Ok(ApiResult.Fail(
                entity.Status == PortalProjectItemStatus.Approved
                    ? "申报已通过,不可重复审核"
                    : "申报已撤回,不可审核"));
        }

        var target = req.Approve ? PortalProjectItemStatus.Approved : PortalProjectItemStatus.Rejected;
        if (entity.Status == target)
        {
            return Results.Ok(ApiResult.Ok());
        }

        // 审查 M-3:读出的状态作为 WHERE 条件下推(条件更新),两名管理员并发审核时后提交者
        // 不再静默覆盖先提交的结果;审计只在更新确实生效后记录
        var (adminId, adminName) = CurrentAdmin(http);
        var now = Infrastructure.BeijingClock.Now;
        var rejectReason = req.Approve ? null : req.Reason!.Trim();
        // ExecuteUpdate 即时执行,不经 SaveChanges:显式事务包住"更新+审计"保证原子(审计失败则更新一并回滚)
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var updated = await db.PortalProjectApplies
            .Where(a => a.Id == id && a.Status == entity.Status)
            .ExecuteUpdateAsync(s => s
                .SetProperty(a => a.Status, target)
                .SetProperty(a => a.RejectReason, rejectReason)
                .SetProperty(a => a.ReviewedById, adminId)
                .SetProperty(a => a.UpdateTime, now), ct);
        if (updated == 0)
        {
            return Results.Json(ApiResult.Fail("申报状态已被其他管理员变更,请刷新后重试"),
                statusCode: StatusCodes.Status409Conflict);
        }

        await audit.LogAsync(adminId, adminName, "门户申报审核",
            $"{(req.Approve ? "通过" : "驳回")}申报「{entity.Title}」{(req.Approve ? string.Empty : $",原因:{rejectReason}")}", ct);
        await tx.CommitAsync(ct);
        return Results.Ok(ApiResult.Ok("已审核"));
    }

    private static async Task<IResult> ListPublicitiesAsync(
        XsBigDataDbContext db, int page = 1, int pageSize = 15, CancellationToken ct = default)
    {
        // 安全审查 P4:page 上界封顶,消除超大偏移 Skip
        page = Math.Clamp(page, 1, Paging.MaxPortalPage);
        pageSize = Math.Clamp(pageSize, 1, 50);
        var query = db.PortalProjectPublicities.AsNoTracking();
        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(p => p.CreateTime)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(p => new PortalPublicityRow(
                p.Id, p.Title, p.Author, p.Digest, p.CoverImage, p.SourceUrl,
                p.Active, p.StartDate, p.EndDate, p.CreateTime))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<PortalPublicityRow>>.Ok(new PagedResult<PortalPublicityRow>(items, total)));
    }

    private static async Task<IResult> GetPublicityAsync(int id, XsBigDataDbContext db, CancellationToken ct)
    {
        var item = await db.PortalProjectPublicities.AsNoTracking()
            .Where(p => p.Id == id)
            // 审查 X-7(2026-09-09):补 CreateTime——前端 PortalPublicityDetail 声明 createTime 必填,
            // 详情投影独缺该字段致运行时 undefined、类型在骗人
            .Select(p => new PortalPublicityDetail(
                p.Id, p.Title, p.Author, p.Digest, p.ContentHtml, p.CoverImage, p.SourceUrl,
                p.Active, p.StartDate, p.EndDate, p.CreateTime))
            .FirstOrDefaultAsync(ct);
        return item is null
            ? Results.Json(ApiResult.Fail("公示不存在"), statusCode: StatusCodes.Status404NotFound)
            : Results.Ok(ApiResponse<PortalPublicityDetail>.Ok(item));
    }

    /// <summary>公示详情(GET /api/portal-admin/project-publicities/{id})。</summary>
    public sealed record PortalPublicityDetail(
        int Id, string Title, string? Author, string? Digest, string ContentHtml, string? CoverImage,
        string? SourceUrl, bool Active, DateTime? StartDate, DateTime? EndDate, DateTime CreateTime);

    private static async Task<IResult> CreatePublicityAsync(
        PortalPublicitySaveRequest req, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        if (req.StartDate is { } s && req.EndDate is { } e && s > e)
        {
            return Results.Ok(ApiResult.Fail("申报开始日期不能晚于结束日期"));
        }

        var (adminId, adminName) = CurrentAdmin(http);
        var now = Infrastructure.BeijingClock.Now;
        var entity = new PortalProjectPublicity
        {
            Title = req.Title.Trim(),
            Author = req.Author?.Trim(),
            Digest = req.Digest?.Trim(),
            ContentHtml = PortalHtmlText.FromPlainText(req.Content),
            CoverImage = req.CoverImage?.Trim(),
            SourceUrl = req.SourceUrl?.Trim(),
            Active = true,
            StartDate = req.StartDate,
            EndDate = req.EndDate,
            CreatorId = adminId,
            CreateTime = now,
            UpdateTime = now,
        };
        db.PortalProjectPublicities.Add(entity);
        // 安全审查 M-6:创建动作补审计留痕。审计详情须含公示 Id(Id 由 SaveChanges 回填,
        // Enqueue 只能赶在 SaveChanges 之前),故按 ReviewApplyAsync 口径用显式事务包住
        // "创建+审计"保证原子——审计失败则创建一并回滚
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.SaveChangesAsync(ct);
        await audit.LogAsync(adminId, adminName, "门户公示创建", $"创建公示「{entity.Title}」(Id:{entity.Id})", ct);
        await tx.CommitAsync(ct);
        return Results.Ok(ApiResponse<int>.Ok(entity.Id, "公示已发布"));
    }

    private static async Task<IResult> UpdatePublicityAsync(
        int id, PortalPublicitySaveRequest req, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        var entity = await db.PortalProjectPublicities.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (entity is null)
        {
            return Results.Json(ApiResult.Fail("公示不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        if (req.StartDate is { } s && req.EndDate is { } e && s > e)
        {
            return Results.Ok(ApiResult.Fail("申报开始日期不能晚于结束日期"));
        }

        entity.Title = req.Title.Trim();
        entity.Author = req.Author?.Trim();
        entity.Digest = req.Digest?.Trim();
        entity.ContentHtml = PortalHtmlText.FromPlainText(req.Content);
        entity.CoverImage = req.CoverImage?.Trim();
        entity.SourceUrl = req.SourceUrl?.Trim();
        entity.StartDate = req.StartDate;
        entity.EndDate = req.EndDate;
        entity.UpdateTime = Infrastructure.BeijingClock.Now;
        // 安全审查 M-6:修改动作补审计留痕——Enqueue 与业务写入共用下一次 SaveChanges
        // 原子提交(口径同 CreateAcceptanceAsync);公示实体无修改人列,操作者落在审计详情
        var (adminId, adminName) = CurrentAdmin(http);
        audit.Enqueue(adminId, adminName, "门户公示修改",
            $"修改公示「{entity.Title}」(Id:{id}),操作人:{adminName}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("已保存"));
    }

    private static async Task<IResult> TogglePublicityAsync(
        int id, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        // 安全审查 M-6:预查由 AnyAsync 改为投影(标题供审计详情复用),存在性与取材一查询两用
        var entity = await db.PortalProjectPublicities.AsNoTracking()
            .Where(p => p.Id == id)
            .Select(p => new { p.Id, p.Title })
            .FirstOrDefaultAsync(ct);
        if (entity is null)
        {
            return Results.Json(ApiResult.Fail("公示不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        // 审查 M-3:取反下推为单条 UPDATE,并发开关各按库内现值翻转,不出现读—翻—写互相覆盖;
        // 返回文案在更新后回读(仅影响展示,翻转本身已原子)。
        // 安全审查 M-6:开关动作补审计留痕——ExecuteUpdate 即时执行不经 SaveChanges,
        // 显式事务包住"翻转+审计"保证原子(口径同 ReviewApplyAsync);
        // 公示实体无修改人列,操作者落在审计详情
        var (adminId, adminName) = CurrentAdmin(http);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var updated = await db.PortalProjectPublicities
            .Where(p => p.Id == id)
            .ExecuteUpdateAsync(s => s
                .SetProperty(p => p.Active, p => !p.Active)
                .SetProperty(p => p.UpdateTime, Infrastructure.BeijingClock.Now), ct);
        if (updated == 0)
        {
            // 预查与翻转之间被并发删除:翻转未生效,不落审计
            return Results.Json(ApiResult.Fail("公示不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        var active = await db.PortalProjectPublicities.AsNoTracking()
            .Where(p => p.Id == id)
            .Select(p => p.Active)
            .SingleAsync(ct);
        await audit.LogAsync(adminId, adminName, "门户公示上线下线",
            $"{(active ? "上线" : "下线")}公示「{entity.Title}」(Id:{id}),操作人:{adminName}", ct);
        await tx.CommitAsync(ct);
        return Results.Ok(ApiResult.Ok(active ? "已恢复进行中" : "已结束"));
    }

    private static async Task<IResult> ListAcceptancesAsync(
        XsBigDataDbContext db, int page = 1, int pageSize = 15, CancellationToken ct = default)
    {
        // 安全审查 P4:page 上界封顶,消除超大偏移 Skip
        page = Math.Clamp(page, 1, Paging.MaxPortalPage);
        pageSize = Math.Clamp(pageSize, 1, 50);
        var query = db.PortalProjectAcceptances.AsNoTracking();
        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(c => c.CreateTime)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(c => new PortalAcceptanceRow(
                c.Id, c.ApplyId, c.Apply!.Title, c.Apply.User!.LoginName, c.Digest, c.Passed, c.CreateTime))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<PortalAcceptanceRow>>.Ok(new PagedResult<PortalAcceptanceRow>(items, total)));
    }

    private static async Task<IResult> CreateAcceptanceAsync(
        PortalAcceptanceCreateRequest req, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        var apply = await db.PortalProjectApplies.AsNoTracking().FirstOrDefaultAsync(a => a.Id == req.ApplyId, ct);
        if (apply is null)
        {
            return Results.Ok(ApiResult.Fail("申报不存在"));
        }

        if (apply.Status != PortalProjectItemStatus.Approved)
        {
            return Results.Ok(ApiResult.Fail("仅审核通过的申报可录入验收"));
        }

        var duplicated = await db.PortalProjectAcceptances.AsNoTracking().AnyAsync(c => c.ApplyId == req.ApplyId, ct);
        if (duplicated)
        {
            return Results.Ok(ApiResult.Fail("该申报已录入过验收"));
        }

        var (adminId, adminName) = CurrentAdmin(http);
        var entity = new PortalProjectAcceptance
        {
            ApplyId = req.ApplyId,
            UserId = apply.UserId,
            Digest = req.Digest.Trim(),
            Passed = req.Passed,
            CreatorId = adminId,
            CreateTime = Infrastructure.BeijingClock.Now,
        };
        db.PortalProjectAcceptances.Add(entity);
        audit.Enqueue(adminId, adminName, "门户验收录入",
            $"对申报「{apply.Title}」录入验收({(req.Passed ? "通过" : "不通过")})");
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (PgErrors.IsUniqueViolation(ex))
        {
            // 审查 2026-09-08 A-9:并发录入穿透查重的兜底(apply_id 唯一约束转业务文案;
            // 审查 L-6:改按 SqlState 判定,替代字符串匹配)
            return Results.Ok(ApiResult.Fail("该申报已录入过验收"));
        }
        return Results.Ok(ApiResponse<int>.Ok(entity.Id, "验收已录入"));
    }
}
