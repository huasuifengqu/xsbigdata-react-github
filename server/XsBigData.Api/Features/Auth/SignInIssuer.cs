using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Features.Menus;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Auth;

/// <summary>
/// 登录签发段(审查 2026-10-07 A-6 收尾自 AuthEndpoints 机械搬出,行为原样、仅 private 改 internal):
/// 签发会话 Cookie 并组装 Me 响应载荷的唯一出口,密码直登/首次初始化/改密/二步通过四条路径共用;
/// 连带登录票据构造、MeScope/菜单树装配、全域与基地可选集判定,以及 Me 载荷的契约 record——
/// 这批成员只被认证端点消费,与端点注册层分开后 AuthEndpoints 回到纯路由 + handler 形态。
/// </summary>
internal static class SignInIssuer
{
    /// <summary>
    /// 签发段单一出口(密码直登/首次初始化/改密/二步通过四条路径共用):签发会话 Cookie 并组装
    /// Me 响应载荷。信封包装与响应类型(login 包 LoginResult,其余包 MeResponse)由调用方决定。
    /// 调用方已完成限流、凭证校验与登录留痕。
    /// </summary>
    internal static async Task<MeResponse> BuildSignedInResponseAsync(
        XsBigDataDbContext db, HttpContext http, User user, string origClaim, CancellationToken ct)
    {
        // xs:base 默认值:非全域 = 关联基地 BaseId 最小者;全域/无关联不签(null = 合并视图)
        var scopeAll = await IsScopeAllAsync(db, user, ct);
        var defaultBase = scopeAll
            ? default(int?)
            : await db.UserBases.AsNoTracking()
                .Where(ub => ub.UserId == user.Id)
                .OrderBy(ub => ub.BaseId)
                .Select(ub => (int?)ub.BaseId)
                .FirstOrDefaultAsync(ct);
        var identity = await BuildIdentityAsync(db, user, defaultBase, origClaim, ct);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity));

        var menus = await LoadUserMenusAsync(db, user, ct);
        var roles = user.UserRoles.Select(ur => ur.Role!.Name).Distinct().ToList();
        var scope = await BuildMeScopeAsync(db, user, scopeAll, defaultBase, ct);
        return new MeResponse(
            new MeUser(user.Id, user.Username, user.DisplayName, roles),
            [.. PrincipalPermissions.OfPrincipal(new ClaimsPrincipal(identity))],
            menus,
            scope);
    }

    /// <summary>全域判定:内置 admin(与 PrincipalPermissions 超管口径一致)或任一启用角色勾了 DataScopeAll。</summary>
    internal static async Task<bool> IsScopeAllAsync(XsBigDataDbContext db, User user, CancellationToken ct) =>
        user.Username == PrincipalPermissions.BuiltInAdminName
        || await db.UserRoles.AsNoTracking()
            .AnyAsync(ur => ur.UserId == user.Id && ur.Role!.State && ur.Role.DataScopeAll, ct);

    /// <summary>基地是否在该用户可选集内(非全域=关联∩启用;全域=存在且启用)。</summary>
    internal static async Task<bool> IsBaseSelectableAsync(XsBigDataDbContext db, User user, int baseId, CancellationToken ct) =>
        user.Username == PrincipalPermissions.BuiltInAdminName || await IsScopeAllAsync(db, user, ct)
            ? await db.Bases.AsNoTracking().AnyAsync(b => b.Id == baseId && b.State, ct)
            : await db.UserBases.AsNoTracking()
                .AnyAsync(ub => ub.UserId == user.Id && ub.BaseId == baseId && ub.Base!.State, ct);

    /// <summary>
    /// 构造登录票据(登录与切换当前基地共用,避免口径漂移):权限码 + 安全戳 + 当前基地 + 会话起点。
    /// currentBase 由调用方先行校验(IScopeAllAsync/IsBaseSelectableAsync);
    /// origClaim 为登录时刻(xs:orig,绝对会话上限的判定基准,见 SessionValidator),登录/改密传新值,
    /// 切换基地传存量值原样携带。
    /// </summary>
    internal static async Task<ClaimsIdentity> BuildIdentityAsync(
        XsBigDataDbContext db, User user, int? currentBase, string origClaim, CancellationToken ct)
    {
        var permissions = await PrincipalPermissions.OfUserAsync(db, user.Id, user.Username, ct);
        var identity = new ClaimsIdentity(CookieAuthenticationDefaults.AuthenticationScheme);
        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()));
        identity.AddClaim(new Claim(ClaimTypes.Name, user.DisplayName));
        identity.AddClaim(new Claim(AppPermissions.UsernameClaimType, user.Username));
        AuthSession.AddStampClaim(identity, user.SecurityStamp);
        identity.AddClaim(new Claim(AuthSession.OrigClaimType, origClaim));
        foreach (var code in permissions)
        {
            identity.AddClaim(new Claim(AppPermissions.ClaimType, code));
        }

        if (currentBase is { } baseId)
        {
            identity.AddClaim(new Claim(AuthSession.BaseClaimType, baseId.ToString(CultureInfo.InvariantCulture)));
        }

        return identity;
    }

    /// <summary>MeScope:可选基地清单(排序同 /api/bases/items)+ 当前基地(claim 必须落在可选集,否则回落 null)。</summary>
    internal static async Task<MeScope> BuildMeScopeAsync(
        XsBigDataDbContext db, User user, bool scopeAll, int? claimedBase, CancellationToken ct)
    {
        List<MeScopeItem> bases = scopeAll
            ? await db.Bases.AsNoTracking()
                .Where(b => b.State)
                .OrderBy(b => b.SortOrder).ThenBy(b => b.Id)
                .Select(b => new MeScopeItem(b.Id, b.Name))
                .ToListAsync(ct)
            : await db.UserBases.AsNoTracking()
                .Where(ub => ub.UserId == user.Id && ub.Base!.State)
                .OrderBy(ub => ub.Base!.SortOrder).ThenBy(ub => ub.BaseId)
                .Select(ub => new MeScopeItem(ub.BaseId, ub.Base!.Name))
                .ToListAsync(ct);

        var selectable = bases.Select(b => b.Id).ToHashSet();
        return new MeScope(scopeAll, bases, claimedBase is { } cb && selectable.Contains(cb) ? cb : null);
    }

    /// <summary>当前用户可见菜单树:启用角色勾选且启用的菜单(M/C/F 全量,前端按需消费)。</summary>
    internal static async Task<List<MenuNode>> LoadUserMenusAsync(XsBigDataDbContext db, User user, CancellationToken ct)
    {
        if (user.Username == PrincipalPermissions.BuiltInAdminName)
        {
            var all = await db.Menus.AsNoTracking().Where(m => m.State).ToListAsync(ct);
            return MenuTree.Build(all);
        }

        var roleIds = user.UserRoles.Select(ur => ur.RoleId).ToList();
        var menus = await db.RoleMenus
            .Where(rm => roleIds.Contains(rm.RoleId) && rm.Role!.State)
            .Select(rm => rm.Menu!)
            .Where(m => m.State)
            .Distinct()
            .AsNoTracking()
            .ToListAsync(ct);
        return MenuTree.Build(menus);
    }
}

/// <summary>Me 响应载荷的当前用户(签发段组装,原 AuthEndpoints 内嵌 record 原样搬出)。</summary>
public sealed record MeUser(int Id, string Username, string DisplayName, IReadOnlyList<string> Roles);

public sealed record MeScopeItem(int Id, string Name);

/// <summary>按基地数据范围(前端切换器/菜单收缩的唯一数据源)。Bases = 可选集,排序同 /api/bases/items。</summary>
public sealed record MeScope(bool ScopeAll, IReadOnlyList<MeScopeItem> Bases, int? CurrentBaseId);

public sealed record MeResponse(
    MeUser User, IReadOnlyList<string> Permissions, List<MenuNode> Menus, MeScope Scope);
