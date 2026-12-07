using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户管理端审核接口(P3,前后台一体过闸——方案 §三-2):
/// 门户账号审核(拒审/通过,拒审原因回传发布者)+ 供需信息审核(先审后显)。
/// 权限码 portalUser:audit / portalSupply:audit,走管理端 XS.Auth 体系。
/// </summary>
public static class PortalAdminEndpoints
{
    public static IEndpointRouteBuilder MapPortalAdminEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/portal-admin").RequireAuthorization();
        group.MapGet("/users", ListUsersAsync).RequirePermission(AppPermissions.PortalUserAudit)
            .ProducesEnvelope<PagedResult<PortalAdminUserRow>>();
        group.MapPost("/users/{id:int}/review", ReviewUserAsync).RequirePermission(AppPermissions.PortalUserAudit)
            .ProducesEnvelope();
        group.MapGet("/supply-demands", ListSupplyAsync).RequirePermission(AppPermissions.PortalSupplyAudit)
            .ProducesEnvelope<PagedResult<PortalAdminSupplyRow>>();
        group.MapPost("/supply-demands/{id:int}/review", ReviewSupplyAsync).RequirePermission(AppPermissions.PortalSupplyAudit)
            .ProducesEnvelope();
        return app;
    }

    public sealed record PortalAdminUserRow(
        int Id, string LoginName, string? CustomerName, string MobilePhone, PortalUserLevel Level,
        string? CompanyName, PortalUserStatus Status, string? RejectReason, DateTime CreateTime);

    public sealed record PortalAdminSupplyRow(
        int Id, string Title, PortalSupplyCategory Category, string Content, string ContactPhone,
        string? Images, PortalSupplyStatus Status, string? RejectReason, string LoginName, DateTime CreateTime);

    /// <summary>
    /// 审核请求(approve=true 通过;false 时 reason 必填,回传发布者/注册人)。
    /// GrantExpert(2026-09-28 攻击面审查 A1):通过时同时授予专家身份——专家可读全站
    /// 咨询线程并回复,属特权身份,唯一授予口收在管理端审核动作(注册侧已封死自选)。
    /// </summary>
    public sealed record PortalReviewRequest(bool Approve, [property: MaxLength(200)] string? Reason, bool GrantExpert = false);

    private static (int Id, string Name) CurrentAdmin(HttpContext http)
    {
        var id = int.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var i) ? i : 0;
        return (id, http.User.FindFirstValue(ClaimTypes.Name) ?? string.Empty);
    }

    private static async Task<IResult> ListUsersAsync(
        XsBigDataDbContext db, PortalUserStatus? status, string? keyword, int page = 1, int pageSize = 15, CancellationToken ct = default)
    {
        // 安全审查 P4:page 上界封顶,消除超大偏移 Skip
        page = Math.Clamp(page, 1, Paging.MaxPortalPage);
        pageSize = Math.Clamp(pageSize, 1, 50);
        var query = db.PortalUsers.AsNoTracking();
        if (status.HasValue)
        {
            query = query.Where(u => u.Status == status.Value);
        }

        if (!string.IsNullOrWhiteSpace(keyword))
        {
            // 安全审查 S7:LIKE 通配符转义统一走 LikeEscape
            query = query.Where(u => EF.Functions.Like(u.LoginName, LikeEscape.ContainsPattern(keyword), @"\")
                || EF.Functions.Like(u.CustomerName, LikeEscape.ContainsPattern(keyword), @"\")
                || EF.Functions.Like(u.CompanyName, LikeEscape.ContainsPattern(keyword), @"\"));
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderBy(u => u.Status).ThenByDescending(u => u.CreateTime)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(u => new PortalAdminUserRow(
                u.Id, u.LoginName, u.CustomerName, u.MobilePhone, u.Level, u.CompanyName, u.Status, u.RejectReason, u.CreateTime))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<PortalAdminUserRow>>.Ok(new PagedResult<PortalAdminUserRow>(items, total)));
    }

    private static async Task<IResult> ReviewUserAsync(
        int id, PortalReviewRequest req, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        var user = await db.PortalUsers.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
        {
            return Results.Json(ApiResult.Fail("账号不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        if (!req.Approve && string.IsNullOrWhiteSpace(req.Reason))
        {
            return Results.Ok(ApiResult.Fail("拒绝必须填写原因"));
        }

        var target = req.Approve ? PortalUserStatus.Approved : PortalUserStatus.Rejected;
        if (user.Status == target)
        {
            return Results.Ok(ApiResult.Ok());
        }

        var (adminId, adminName) = CurrentAdmin(http);
        user.Status = target;
        user.RejectReason = req.Approve ? null : req.Reason!.Trim();
        user.ReviewedById = adminId;
        user.UpdateTime = Infrastructure.BeijingClock.Now;
        // 专家授予(A1):与本轮审核同事务提交,Level 变更随审计可溯源;
        // 授予后轮换安全戳,门户票据里的 level claim 随回查刷新,无需等自然过期
        var grantedExpert = req.Approve && req.GrantExpert && user.Level != PortalUserLevel.Expert;
        if (grantedExpert)
        {
            user.Level = PortalUserLevel.Expert;
            user.SecurityStamp = AuthSession.NewStamp();
        }

        audit.Enqueue(adminId, adminName, "门户账号审核",
            $"{(req.Approve ? "通过" : "拒绝")}门户账号「{user.LoginName}」"
            + (req.Approve ? (grantedExpert ? ",并授予专家身份" : string.Empty) : $",原因:{user.RejectReason}"));
        await db.SaveChangesAsync(ct);
        // 审核结果即时生效:会话回查(PortalSessionValidator)按 Status 判定,拒审后存量会话 5 分钟内失效
        return Results.Ok(ApiResult.Ok("已审核"));
    }

    private static async Task<IResult> ListSupplyAsync(
        XsBigDataDbContext db, PortalSupplyStatus? status, PortalSupplyCategory? category, int page = 1, int pageSize = 15, CancellationToken ct = default)
    {
        // 安全审查 P4:page 上界封顶,消除超大偏移 Skip
        page = Math.Clamp(page, 1, Paging.MaxPortalPage);
        pageSize = Math.Clamp(pageSize, 1, 50);
        var query = db.PortalSupplyDemands.AsNoTracking();
        if (status.HasValue)
        {
            query = query.Where(s => s.Status == status.Value);
        }

        if (category.HasValue)
        {
            query = query.Where(s => s.Category == category.Value);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderBy(s => s.Status).ThenByDescending(s => s.CreateTime)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(s => new PortalAdminSupplyRow(
                s.Id, s.Title, s.Category, s.Content, s.ContactPhone, s.Images,
                s.Status, s.RejectReason, s.User!.LoginName, s.CreateTime))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<PortalAdminSupplyRow>>.Ok(new PagedResult<PortalAdminSupplyRow>(items, total)));
    }

    private static async Task<IResult> ReviewSupplyAsync(
        int id, PortalReviewRequest req, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        var entity = await db.PortalSupplyDemands.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id, ct);
        if (entity is null)
        {
            return Results.Json(ApiResult.Fail("信息不存在"), statusCode: StatusCodes.Status404NotFound);
        }

        if (!req.Approve && string.IsNullOrWhiteSpace(req.Reason))
        {
            return Results.Ok(ApiResult.Fail("拒绝必须填写原因"));
        }

        var target = req.Approve ? PortalSupplyStatus.Published : PortalSupplyStatus.Rejected;
        if (entity.Status == target)
        {
            return Results.Ok(ApiResult.Ok());
        }

        // 审查 2026-09-28:审核走条件更新(读到的状态作 WHERE 谓词,模式同
        // PortalAdminProjectEndpoints.ReviewApplyAsync)——两名管理员并发审核或与发布者撤销并发时,
        // 后提交者不再静默覆盖先提交的结果;审计只在更新确实生效后记录
        var (adminId, adminName) = CurrentAdmin(http);
        var now = Infrastructure.BeijingClock.Now;
        var rejectReason = req.Approve ? null : req.Reason!.Trim();
        // ExecuteUpdate 即时执行,不经 SaveChanges:显式事务包住"更新+审计"保证原子(审计失败则更新一并回滚)
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (entity.Status == PortalSupplyStatus.Withdrawn)
        {
            await PortalSupplyEndpoints.LockAccountAsync(db, entity.UserId, ct);
            if (await PortalSupplyEndpoints.AtSupplyLimitAsync(db, entity.UserId, ct))
                return Results.Ok(ApiResult.Fail(PortalSupplyEndpoints.SupplyLimitMessage));
        }

        var updated = await db.PortalSupplyDemands
            .Where(s => s.Id == id && s.Status == entity.Status)
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.Status, target)
                .SetProperty(x => x.RejectReason, rejectReason)
                .SetProperty(x => x.ReviewedById, adminId)
                .SetProperty(x => x.UpdateTime, now), ct);
        if (updated == 0)
        {
            return Results.Json(ApiResult.Fail("状态已变更,请刷新后重试"),
                statusCode: StatusCodes.Status409Conflict);
        }

        await audit.LogAsync(adminId, adminName, "门户供需审核",
            $"{(req.Approve ? "通过" : "拒绝")}供需信息「{entity.Title}」{(req.Approve ? string.Empty : $",原因:{rejectReason}")}", ct);
        await tx.CommitAsync(ct);
        return Results.Ok(ApiResult.Ok("已审核"));
    }
}
