using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Features.Settings;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Users;

/// <summary>用户管理:分页查询 / 增改删 / 重置密码 / 分配角色。</summary>
public static class UserEndpoints
{
    public static IEndpointRouteBuilder MapUserEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/users").WithTags("用户管理");

        group.MapGet("/", ListAsync).RequirePermission(AppPermissions.UserList)
            .ProducesEnvelope<PagedResult<UserRow>>();
        group.MapPost("/", AddAsync).RequirePermission(AppPermissions.UserAdd)
            .ProducesEnvelope<int>()
            .AddIdempotencyKey();
        group.MapPut("/{id:int}", EditAsync).RequirePermission(AppPermissions.UserEdit)
            .ProducesEnvelope();
        group.MapDelete("/{id:int}", DeleteAsync).RequirePermission(AppPermissions.UserDelete)
            .ProducesEnvelope();
        group.MapPut("/{id:int}/password", ResetPasswordAsync).RequirePermission(AppPermissions.UserResetPwd)
            .ProducesEnvelope();
        group.MapPut("/{id:int}/roles", AssignRolesAsync).RequirePermission(AppPermissions.UserAssignRole)
            .ProducesEnvelope();
        group.MapGet("/{id:int}/bases", GetBaseIdsAsync).RequirePermission(AppPermissions.UserList)
            .ProducesEnvelope<List<int>>();
        group.MapPut("/{id:int}/bases", AssignBasesAsync).RequirePermission(AppPermissions.UserEdit)
            .ProducesEnvelope();

        return app;
    }

    public sealed record UserRow(
        int Id, string Username, string DisplayName, bool State,
        string? Remark, DateTime CreateTime, IReadOnlyList<string> Roles,
        IReadOnlyList<string> BaseNames);

    // 口令注解只钉上限(128),下限交给 PasswordPolicy 业务校验——短口令落业务层中文文案
    // (策略常改而注解随编译固化,双处维护必漂移)
    public sealed record UserSaveRequest(
        [Required] string Username = null!,
        [Required] string DisplayName = null!,
        [Required, MaxLength(128)] string Password = null!,
        string? Remark = null);

    public sealed record UserEditRequest(
        [Required] string DisplayName = null!,
        bool State = true,
        string? Remark = null);

    public sealed record ResetPwdRequest([Required, MaxLength(128)] string Password = null!);

    public sealed record AssignRolesRequest(int[] RoleIds);

    public sealed record AssignBasesRequest(int[] BaseIds);

    private static async Task<IResult> ListAsync(
        XsBigDataDbContext db, CancellationToken ct,
        int page = 1, int pageSize = QueryLimits.PageSizeSmall, string? keyword = null)
    {
        Paging.Clamp(ref page, ref pageSize);
        var query = db.Users.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            query = query.Where(u => EF.Functions.Like(u.Username, LikeEscape.ContainsPattern(keyword), @"\")
                || EF.Functions.Like(u.DisplayName, LikeEscape.ContainsPattern(keyword), @"\"));
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(u => u.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            // 审查 R-2(2026-09-09):单投影挂 UserRoles+UserBases 双集合导航,EF 单查询模式
            // 下行数按 角色数×基地数 笛卡尔放大——拆查询,每集合一趟往返
            .AsSplitQuery()
            .Select(u => new UserRow(
                u.Id, u.Username, u.DisplayName, u.State, u.Remark, u.CreateTime,
                u.UserRoles.Select(ur => ur.Role!.Name).ToList(),
                u.UserBases.Select(ub => ub.Base!.Name).ToList()))
            .ToListAsync(ct);

        return Results.Ok(ApiResponse<PagedResult<UserRow>>.Ok(new PagedResult<UserRow>(items, total)));
    }

    private static async Task<IResult> AddAsync(
        UserSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        if (await db.Users.AnyAsync(u => u.Username == req.Username, ct))
        {
            return Results.Ok(ApiResponse<UserRow>.Fail("用户名已存在"));
        }

        // 口令强度策略(15 位四类 + ASCII 白名单 + 三层黑名单),业务层校验文案可操作;
        // 新建可比登录账号,自定义违禁词实时读词(每次设密生效,登录路径不读)
        if (PasswordPolicy.ValidateForAccount(req.Username, req.Password, null,
                await PasswordPolicySetting.LoadCustomTokensAsync(db, ct)) is { } policyError)
        {
            return Results.Ok(ApiResponse<UserRow>.Fail(policyError));
        }

        var user = new User
        {
            Username = req.Username,
            DisplayName = req.DisplayName,
            PasswordHash = PasswordHasher.Hash(req.Password),
            Remark = req.Remark,
            CreateTime = Infrastructure.BeijingClock.Now,
        };
        db.Users.Add(user);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "用户管理", $"新增了用户 {user.Username}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResponse<int>.Ok(user.Id, "新增成功"));
    }

    private static async Task<IResult> EditAsync(
        int id, UserEditRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("用户不存在"));
        }

        // 安全审查补充报告 A1:原实现 admin 判断只存在于 Delete,持 user:edit 者可禁用 admin
        var editRejected = await RejectIfEscalationAsync(http, db, audit, user, "编辑", ct);
        if (editRejected is not null)
        {
            return editRejected;
        }

        // A2:停用即刻吊销其已发出的会话(启用无需吊销)
        var disabling = !req.State && user.State;

        user.DisplayName = req.DisplayName;
        user.State = req.State;
        user.Remark = req.Remark;
        if (disabling)
        {
            user.SecurityStamp = AuthSession.NewStamp();
        }

        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "用户管理", $"编辑了用户 {user.Username}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    private static async Task<IResult> DeleteAsync(
        int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var user = await db.Users.Include(u => u.UserRoles).FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
        {
            return Results.Ok(ApiResult.Fail("用户不存在"));
        }

        if (user.Username == PrincipalPermissions.BuiltInAdminName)
        {
            return Results.Ok(ApiResult.Fail("内置管理员不允许删除"));
        }

        var deleteRejected = await RejectIfEscalationAsync(http, db, audit, user, "删除", ct);
        if (deleteRejected is not null)
        {
            return deleteRejected;
        }

        db.Users.Remove(user);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "用户管理", $"删除了用户 {user.Username}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok("删除成功"));
    }

    private static async Task<IResult> ResetPasswordAsync(
        int id, ResetPwdRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
        {
            return Results.Ok(ApiResult.Fail("用户不存在"));
        }

        // 安全审查原报告第 5 条:本端点此前无任何 admin 保护,持"重置密码"按钮权限即可接管超管
        var rejected = await RejectIfEscalationAsync(http, db, audit, user, "重置密码", ct);
        if (rejected is not null)
        {
            return rejected;
        }

        // 重置密码同样吃全量策略;管理员重置无可比旧明文(oldPassword=null)
        if (PasswordPolicy.ValidateForAccount(user.Username, req.Password, null,
                await PasswordPolicySetting.LoadCustomTokensAsync(db, ct)) is { } policyError)
        {
            return Results.Ok(ApiResult.Fail(policyError));
        }

        user.PasswordHash = PasswordHasher.Hash(req.Password);
        // A2:改密后吊销该账号全部已登录会话(含疑似泄露者手上的旧 Cookie)
        user.SecurityStamp = AuthSession.NewStamp();
        // 两步验证救援收口(批次 2):重置密码无条件连带关闭(幂等:没开即无操作)——持有
        // user:reset-pwd 权限的管理员即救援通道,不给「开了 2FA 找不回账号」留死角;
        // 只改实体列,随本处 SaveChanges 同批提交
        var twoFactorCleared = TwoFactorService.ClearForReset(user);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "用户管理",
            twoFactorCleared
                ? $"重置了用户 {user.Username} 的密码并关闭两步验证"
                : $"重置了用户 {user.Username} 的密码");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok("密码已重置,该账号的已登录会话已失效"));
    }

    private static async Task<IResult> AssignRolesAsync(
        int id, AssignRolesRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var user = await db.Users.Include(u => u.UserRoles).FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
        {
            return Results.Ok(ApiResult.Fail("用户不存在"));
        }

        // 安全审查补充报告 A1:目标账号当前权限不得高于操作者(否则可"清空超管角色"实施降级攻击)
        var rejected = await RejectIfEscalationAsync(http, db, audit, user, "分配角色", ct);
        if (rejected is not null)
        {
            return rejected;
        }

        // 补充报告 C4:此前不校验角色 id 是否存在,不存在的 id 落成 FK 冲突 → 裸 500
        var ids = req.RoleIds.Distinct().ToList();
        var validIds = await db.Roles.Where(r => ids.Contains(r.Id)).Select(r => r.Id).ToListAsync(ct);
        var missingIds = ids.Except(validIds).ToList();
        if (missingIds.Count > 0)
        {
            return Results.Ok(ApiResult.Fail($"角色不存在:{string.Join("、", missingIds)}"));
        }

        // 补充报告 A1 核心:赋权后的权限集不得高于操作者,阻断"把超级管理员角色赋给自己"
        if (!PrincipalPermissions.IsBuiltInAdmin(http.User))
        {
            var actorPerms = PrincipalPermissions.OfPrincipal(http.User);
            var granted = await PrincipalPermissions.OfRolesAsync(db, validIds, ct);
            if (!PrincipalPermissions.CanActOn(actorPerms, granted))
            {
                await audit.LogAsync(http.User.CurrentUserId, http.User.CurrentUserName, "权限管理",
                    $"越权操作被拒绝:为用户 {user.Username} 分配超出自身权限的角色", ct);
                return Results.Ok(ApiResult.Fail("权限不足:不能授予自己尚未拥有的权限"));
            }
        }

        var superAdminId = await db.Roles
            .Where(r => r.Name == PrincipalPermissions.BuiltInAdminRoleName)
            .Select(r => r.Id)
            .FirstOrDefaultAsync(ct);
        if (user.Username == PrincipalPermissions.BuiltInAdminName && superAdminId != 0 && !ids.Contains(superAdminId))
        {
            return Results.Ok(ApiResult.Fail("admin 必须保留超级管理员角色"));
        }

        // 混合写入(受跟踪变更 + 轮换安全戳的 ExecuteUpdate):显式事务包住"业务+审计"保证原子
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.UserRoles.RemoveRange(user.UserRoles);
        foreach (var roleId in validIds)
        {
            db.UserRoles.Add(new UserRole { UserId = id, RoleId = roleId });
        }

        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "权限管理", $"调整了用户 {user.Username} 的角色");
        await db.SaveChangesAsync(ct);
        // A2:角色变更后吊销目标账号会话,使其以新权限重新登录(不再依赖"等 Cookie 自然过期")
        await AuthSession.RotateUserAsync(db, id, ct);
        await tx.CommitAsync(ct);

        return Results.Ok(ApiResult.Ok("分配成功"));
    }

    /// <summary>用户已关联的基地 id 集(编辑弹窗回显)。</summary>
    private static async Task<IResult> GetBaseIdsAsync(int id, XsBigDataDbContext db, CancellationToken ct)
    {
        var ids = await db.UserBases
            .Where(ub => ub.UserId == id)
            .Select(ub => ub.BaseId)
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<List<int>>.Ok(ids));
    }

    /// <summary>
    /// 关联基地(整体替换)。变更后**轮换安全戳**(审查 N3,2026-09-20):告警连接守卫只比对
    /// 安全戳,不轮换则被摘除基地的账号在常驻连接上无限期继续接收该基地告警;轮换后与角色
    /// 收权同款走守卫摘组踢下线,目标用户重新登录即以新数据范围建连。HTTP 侧数据范围本就
    /// 每请求从库解析(DataScopeContext),xs:base 指向被移除基地时回落 null(合并视图)。
    /// 安全审查 H-1(2026-09-10):本端点是用户管理里唯一漏挂目标级校验的写端点——
    /// ①补 RejectIfEscalationAsync(与编辑/删除/重置密码/分配角色同口径,阻断对更高权限账号的降级);
    /// ②提交的基地必须落在操作者数据范围内(阻断"把自己的基地关联扩到全域"的自我提权)。
    /// </summary>
    private static async Task<IResult> AssignBasesAsync(
        int id, AssignBasesRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        var user = await db.Users.Include(u => u.UserBases).FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
        {
            return Results.Ok(ApiResult.Fail("用户不存在"));
        }

        // H-①:目标级提权校验(目标账号权限不得高于操作者,拒绝动作写审计)
        var rejected = await RejectIfEscalationAsync(http, db, audit, user, "调整基地归属", ct);
        if (rejected is not null)
        {
            return rejected;
        }

        var ids = req.BaseIds.Distinct().ToList();

        // H-②:提交基地 ⊆ 操作者数据范围(全域角色/内置 admin 豁免;AllowedBaseIds 是授权事实,含禁用基地)
        var scope = await scopeCtx.GetAsync(ct);
        if (!scope.ScopeAll && !PrincipalPermissions.IsBuiltInAdmin(http.User))
        {
            var outOfScope = ids.Where(b => !scope.AllowedBaseIds.Contains(b)).ToList();
            if (outOfScope.Count > 0)
            {
                await audit.LogAsync(http.User.CurrentUserId, http.User.CurrentUserName, "权限管理",
                    $"越权操作被拒绝:为用户 {user.Username} 关联超出自身数据范围的基地({string.Join("、", outOfScope)})", ct);
                return Results.Ok(ApiResult.Fail(
                    $"权限不足:不能关联你没有权限的基地({string.Join("、", outOfScope)})"));
            }
        }

        var validIds = await db.Bases
            .Where(b => ids.Contains(b.Id) && b.State)
            .Select(b => b.Id)
            .ToListAsync(ct);
        var missingIds = ids.Except(validIds).ToList();
        if (missingIds.Count > 0)
        {
            return Results.Ok(ApiResult.Fail($"基地不存在或已禁用:{string.Join("、", missingIds)}"));
        }

        // 混合写入(受跟踪变更 + 轮换安全戳的 ExecuteUpdate):显式事务包住"业务+审计"保证原子
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.UserBases.RemoveRange(user.UserBases);
        foreach (var baseId in validIds)
        {
            db.UserBases.Add(new UserBase { UserId = id, BaseId = baseId });
        }

        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "用户管理",
            $"调整了用户 {user.Username} 的基地归属({validIds.Count} 个基地)");
        await db.SaveChangesAsync(ct);
        // 审查 N3:基地授权事实变更同角色变更一样轮换安全戳(A2 同款),令告警连接守卫
        // 按停用/改密/角色收权同款路径摘组踢下线,旧连接不再残留被移除基地的告警数据面
        await AuthSession.RotateUserAsync(db, id, ct);
        await tx.CommitAsync(ct);

        return Results.Ok(ApiResult.Ok("关联成功"));
    }

    /// <summary>
    /// 越权校验(安全审查补充报告 A1 / 原报告第 5 条):目标账号的权限集必须是操作者权限集的子集。
    /// 内置 admin 的权限集即全码,故除 admin 自身外无人可编辑/删除/重置其密码/改其角色——
    /// 一次性封堵三条提权路径,且不必在每个端点硬编码 admin 判断。
    /// 拒绝动作写审计,便于事后溯源(补充报告 B5)。
    /// </summary>
    private static async Task<IResult?> RejectIfEscalationAsync(
        HttpContext http, XsBigDataDbContext db, AuditService audit, User target, string action, CancellationToken ct)
    {
        if (PrincipalPermissions.IsBuiltInAdmin(http.User))
        {
            return null;
        }

        var actorPerms = PrincipalPermissions.OfPrincipal(http.User);
        var targetPerms = await PrincipalPermissions.OfUserAsync(db, target.Id, target.Username, ct);
        if (PrincipalPermissions.CanActOn(actorPerms, targetPerms))
        {
            return null;
        }

        await audit.LogAsync(http.User.CurrentUserId, http.User.CurrentUserName, "权限管理",
            $"越权操作被拒绝:尝试{action}用户 {target.Username}(目标权限高于操作者)", ct);
        return Results.Ok(ApiResult.Fail(
            $"权限不足:用户 {target.Username} 拥有你没有的权限,无法对其{action}"));
    }

}
