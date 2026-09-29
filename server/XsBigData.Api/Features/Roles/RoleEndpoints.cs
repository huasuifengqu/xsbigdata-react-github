using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Roles;

/// <summary>角色管理:CRUD + 菜单授权(整树提交勾选)。</summary>
public static class RoleEndpoints
{
    public static IEndpointRouteBuilder MapRoleEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/roles").WithTags("角色管理");

        group.MapGet("/", ListAsync).RequirePermission(AppPermissions.RoleList)
            .ProducesEnvelope<List<RoleRow>>();
        group.MapGet("/{id:int}/menus", GetMenuIdsAsync).RequirePermission(AppPermissions.RoleList)
            .ProducesEnvelope<List<int>>();
        group.MapPost("/", AddAsync).RequirePermission(AppPermissions.RoleAdd)
            .ProducesEnvelope<int>();
        group.MapPut("/{id:int}", EditAsync).RequirePermission(AppPermissions.RoleEdit)
            .ProducesEnvelope();
        group.MapDelete("/{id:int}", DeleteAsync).RequirePermission(AppPermissions.RoleDelete)
            .ProducesEnvelope();
        group.MapPut("/{id:int}/menus", GrantMenusAsync).RequirePermission(AppPermissions.RoleAuth)
            .ProducesEnvelope();

        return app;
    }

    public sealed record RoleRow(
        int Id, string Name, string? Remark, bool State, bool DataScopeAll,
        DateTime CreateTime, int UserCount, int MenuCount);

    public sealed record RoleSaveRequest(
        [Required] string Name = null!,
        string? Remark = null,
        bool State = true,
        bool DataScopeAll = false);

    public sealed record GrantMenusRequest(int[] MenuIds);

    private static async Task<IResult> ListAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        // 角色列表行聚合(每角色用户数/菜单数)。
        // 原 A-P2-9 想一次 UNION ALL 取回两计数,但 EF Core 无法把“分组后投影到 record
        // 再 Concat”翻译成 SQL UNION,运行时抛 Unable to translate set operation after
        // client projection —— 改两趟纯 GROUP BY 聚合(均为可稳定翻译的形状),按 RoleId
        // 内存合并:user_roles/role_menus 聚合结果行数 = 角色数级,无 N+1 也无两处重复扫表。
        var userCounts = await db.UserRoles
            .GroupBy(ur => ur.RoleId)
            .Select(g => new { RoleId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.RoleId, x => x.Count, ct);
        var menuCounts = await db.RoleMenus
            .GroupBy(rm => rm.RoleId)
            .Select(g => new { RoleId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.RoleId, x => x.Count, ct);

        var roles = await db.Roles.AsNoTracking()
            .OrderBy(r => r.Id)
            .ToListAsync(ct);

        var items = roles
            .Select(r => new RoleRow(
                r.Id, r.Name, r.Remark, r.State, r.DataScopeAll, r.CreateTime,
                userCounts.GetValueOrDefault(r.Id), menuCounts.GetValueOrDefault(r.Id)))
            .ToList();

        return Results.Ok(ApiResponse<List<RoleRow>>.Ok(items));
    }

    /// <summary>角色已授权的菜单 id 集(授权树回显用)。</summary>
    private static async Task<IResult> GetMenuIdsAsync(int id, XsBigDataDbContext db, CancellationToken ct)
    {
        var ids = await db.RoleMenus
            .Where(rm => rm.RoleId == id)
            .Select(rm => rm.MenuId)
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<List<int>>.Ok(ids));
    }

    private static async Task<IResult> AddAsync(
        RoleSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        if (await db.Roles.AnyAsync(r => r.Name == req.Name, ct))
        {
            return Results.Ok(ApiResponse<int>.Fail("角色名已存在"));
        }

        // 数据范围也是权限:非全域操作者不能创建带全域开关的角色(否则给自己授全量数据视角)
        if (req.DataScopeAll && !(await scopeCtx.GetAsync(ct)).ScopeAll)
        {
            return Results.Ok(ApiResponse<int>.Fail("权限不足:全域数据开关仅全域用户可授予"));
        }

        var role = new Role
        {
            Name = req.Name,
            Remark = req.Remark,
            State = req.State,
            DataScopeAll = req.DataScopeAll,
            CreateTime = Infrastructure.BeijingClock.Now,
        };
        db.Roles.Add(role);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "角色管理", $"新增了角色 {role.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResponse<int>.Ok(role.Id, "新增成功"));
    }

    private static async Task<IResult> EditAsync(
        int id, RoleSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        var role = await db.Roles.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (role is null)
        {
            return Results.Ok(ApiResult.Fail("角色不存在"));
        }

        if (role.Name == PrincipalPermissions.BuiltInAdminRoleName && req.Name != role.Name)
        {
            return Results.Ok(ApiResult.Fail("内置角色不允许改名"));
        }

        // 权限解析现已消费 Role.State,停用内置超管角色会让其全部持有者瞬间失权(admin 除外),禁止
        if (role.Name == PrincipalPermissions.BuiltInAdminRoleName && !req.State)
        {
            return Results.Ok(ApiResult.Fail("内置角色不允许停用"));
        }

        // 内置超管角色恒为全域(DbSeeder 幂等补写),不允许经界面取消
        if (role.Name == PrincipalPermissions.BuiltInAdminRoleName && role.DataScopeAll && !req.DataScopeAll)
        {
            return Results.Ok(ApiResult.Fail("内置角色必须保留全域数据开关"));
        }

        // 审查 XS-NET-04:编辑前先做目标级校验——低权限操作者不得停用/改名/清空权限高于自己的角色
        var editRejected = await RejectIfEscalationAsync(http, db, audit, scopeCtx, role, "编辑", ct);
        if (editRejected is not null)
        {
            return editRejected;
        }

        // 数据范围也是权限:非全域操作者不能开启全域开关(否则给自己授全量数据视角)
        if (req.DataScopeAll && !role.DataScopeAll && !(await scopeCtx.GetAsync(ct)).ScopeAll)
        {
            return Results.Ok(ApiResult.Fail("权限不足:全域数据开关仅全域用户可授予"));
        }

        // A2:停用角色会削减成员权限,轮换其安全戳让成员以新权限重新登录
        var roleDisabling = !req.State && role.State;

        if (await db.Roles.AnyAsync(r => r.Name == req.Name && r.Id != id, ct))
        {
            return Results.Ok(ApiResult.Fail("角色名已存在"));
        }

        role.Name = req.Name;
        role.Remark = req.Remark;
        role.State = req.State;
        role.DataScopeAll = req.DataScopeAll;
        // 混合写入(受跟踪变更 + 停用时轮换成员安全戳的 ExecuteUpdate):显式事务包住"业务+审计"保证原子
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "角色管理", $"编辑了角色 {role.Name}");
        await db.SaveChangesAsync(ct);
        if (roleDisabling)
        {
            await AuthSession.RotateRoleMembersAsync(db, id, ct);
        }

        await tx.CommitAsync(ct);

        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    private static async Task<IResult> DeleteAsync(
        int id, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        var role = await db.Roles.Include(r => r.UserRoles).FirstOrDefaultAsync(r => r.Id == id, ct);
        if (role is null)
        {
            return Results.Ok(ApiResult.Fail("角色不存在"));
        }

        if (role.Name == PrincipalPermissions.BuiltInAdminRoleName)
        {
            return Results.Ok(ApiResult.Fail("内置角色不允许删除"));
        }

        var deleteRejected = await RejectIfEscalationAsync(http, db, audit, scopeCtx, role, "删除", ct);
        if (deleteRejected is not null)
        {
            return deleteRejected;
        }

        if (role.UserRoles.Count > 0)
        {
            return Results.Ok(ApiResult.Fail("该角色下仍有用户,请先解除分配"));
        }

        db.Roles.Remove(role);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "角色管理", $"删除了角色 {role.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok("删除成功"));
    }

    /// <summary>授权:以提交的 MenuId 全集替换该角色的全部授权。</summary>
    private static async Task<IResult> GrantMenusAsync(
        int id, GrantMenusRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        var role = await db.Roles.Include(r => r.RoleMenus).FirstOrDefaultAsync(r => r.Id == id, ct);
        if (role is null)
        {
            return Results.Ok(ApiResult.Fail("角色不存在"));
        }

        if (role.Name == PrincipalPermissions.BuiltInAdminRoleName)
        {
            return Results.Ok(ApiResult.Fail("内置超管角色始终拥有全部权限,无需授权"));
        }

        // 审查 XS-NET-04:授权前先做目标级校验——低权限操作者不得清空/改写权限高于自己的角色的授权
        var grantRejected = await RejectIfEscalationAsync(http, db, audit, scopeCtx, role, "授权", ct);
        if (grantRejected is not null)
        {
            return grantRejected;
        }

        var validIds = await db.Menus.Where(m => req.MenuIds.Contains(m.Id)).Select(m => m.Id).ToListAsync(ct);

        // 安全审查补充报告 A1 路径①:持 role:auth 者可给"自己所在角色"勾全菜单树完成自我提权。
        // 授予的权限集必须是操作者权限集的子集——想拿到全树,操作者本身就得已拥有全树。
        if (!PrincipalPermissions.IsBuiltInAdmin(http.User))
        {
            var actorPerms = PrincipalPermissions.OfPrincipal(http.User);
            var granted = await PrincipalPermissions.OfMenusAsync(db, validIds, ct);
            if (!PrincipalPermissions.CanActOn(actorPerms, granted))
            {
                await audit.LogAsync(http.User.CurrentUserId, http.User.CurrentUserName, "权限管理",
                    $"越权操作被拒绝:为角色 {role.Name} 授予超出自身权限的菜单", ct);
                return Results.Ok(ApiResult.Fail("权限不足:不能授予自己尚未拥有的权限"));
            }
        }

        // 混合写入(受跟踪变更 + 轮换成员安全戳的 ExecuteUpdate):显式事务包住"业务+审计"保证原子
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.RoleMenus.RemoveRange(role.RoleMenus);
        foreach (var menuId in validIds)
        {
            db.RoleMenus.Add(new RoleMenu { RoleId = id, MenuId = menuId });
        }
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "权限管理", $"调整了角色 {role.Name} 的菜单授权");
        await db.SaveChangesAsync(ct);
        // A2:授权变更影响该角色全部成员,轮换其安全戳让新权限立即生效
        await AuthSession.RotateRoleMembersAsync(db, id, ct);
        await tx.CommitAsync(ct);

        return Results.Ok(ApiResult.Ok("授权成功"));
    }

    /// <summary>
    /// 越权校验(安全审查补充报告 A1):角色所蕴含的权限集必须是操作者权限集的子集。
    /// 审查 XS-NET-04 补两点:① 编辑/授权也走本校验(原先只有删除有);② 全域数据开关视为角色权限的一部分,
    /// 非全域操作者不得处置携带全域位的角色(阻断"停用/清空高权限角色"的越权降级路径)。
    /// </summary>
    private static async Task<IResult?> RejectIfEscalationAsync(
        HttpContext http, XsBigDataDbContext db, AuditService audit, DataScopeContext scopeCtx,
        Role target, string action, CancellationToken ct)
    {
        if (PrincipalPermissions.IsBuiltInAdmin(http.User))
        {
            return null;
        }

        if (target.DataScopeAll && !(await scopeCtx.GetAsync(ct)).ScopeAll)
        {
            await audit.LogAsync(http.User.CurrentUserId, http.User.CurrentUserName, "权限管理",
                $"越权操作被拒绝:尝试{action}携带全域数据开关的角色 {target.Name}", ct);
            return Results.Ok(ApiResult.Fail($"权限不足:角色 {target.Name} 携带全域数据开关,无法对其{action}"));
        }

        var actorPerms = PrincipalPermissions.OfPrincipal(http.User);
        var targetPerms = await PrincipalPermissions.OfRolesAsync(db, [target.Id], ct);
        if (PrincipalPermissions.CanActOn(actorPerms, targetPerms))
        {
            return null;
        }

        await audit.LogAsync(http.User.CurrentUserId, http.User.CurrentUserName, "权限管理",
            $"越权操作被拒绝:尝试{action}角色 {target.Name}(角色权限高于操作者)", ct);
        return Results.Ok(ApiResult.Fail($"权限不足:角色 {target.Name} 蕴含你没有的权限,无法对其{action}"));
    }

}
