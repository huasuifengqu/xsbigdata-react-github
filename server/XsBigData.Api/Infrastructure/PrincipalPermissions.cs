using System.Collections.ObjectModel;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Features.Menus;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 权限解析与越权判定的唯一事实源。
///
/// 背景(安全审查补充报告 A1 / 原报告第 5 条):此前权限解析散落在 <see cref="AuthEndpoints"/> 内,
/// 且"能否操作某个账号/角色"完全不做判定,留下三条提权路径:
///   ① 持 role:auth 者可给**自己所在角色**勾全菜单树;
///   ② 持 user:assignRole 者可把"超级管理员"角色赋给自己;
///   ③ 持 user:resetPwd / user:edit 者可重置或禁用 admin。
/// 三者共同点:都不需要碰 admin 账号本身。
///
/// 统一规则:**不能授予、也不能操作自己尚未拥有的权限**
/// —— 目标权限集必须是操作者权限集的子集。登录发码与越权判定共用同一套解析,避免口径漂移。
///
/// 解析口径(本次顺带收口的历史差异):
/// - 内置 admin:发 <see cref="AppPermissions.All"/> 全码(含尚未挂菜单的码,如 sensorReading:*);
/// - 其余账号:其**启用中**角色下**启用中**的 F 型菜单权限码。
///   历史实现未过滤 Role.State / Menu.State,导致"停用角色""停用按钮"形同虚设。
/// </summary>
public static class PrincipalPermissions
{
    /// <summary>内置超管账号名。仅此账号拥有未在菜单树注册的权限码。</summary>
    public const string BuiltInAdminName = "admin";

    /// <summary>内置超管角色名:种子为其勾全树,改名/删除/停用均被禁止(见 RoleEndpoints)。</summary>
    public const string BuiltInAdminRoleName = "超级管理员";

    private static readonly IReadOnlySet<string> AllSet =
        new ReadOnlySet<string>(AppPermissions.All.ToHashSet(StringComparer.Ordinal));

    private static readonly IReadOnlySet<string> EmptySet = ReadOnlySet<string>.Empty;

    /// <summary>全量注册权限码(只读)。</summary>
    public static IReadOnlySet<string> All => AllSet;

    /// <summary>当前调用者的权限码集合(取自已认证的 Cookie claims)。</summary>
    public static IReadOnlySet<string> OfPrincipal(ClaimsPrincipal principal) =>
        principal.FindAll(AppPermissions.ClaimType).Select(c => c.Value).ToHashSet(StringComparer.Ordinal);

    /// <summary>当前调用者的登录名(未认证返回 null)。</summary>
    public static string? UsernameOf(ClaimsPrincipal principal) =>
        principal.FindFirstValue(AppPermissions.UsernameClaimType);

    /// <summary>是否内置超管账号。超管不受子集规则约束,否则无法自维护(其权限集即全集)。</summary>
    public static bool IsBuiltInAdmin(ClaimsPrincipal principal) =>
        string.Equals(UsernameOf(principal), BuiltInAdminName, StringComparison.Ordinal);

    /// <summary>某账号的实际权限码集合。</summary>
    public static async Task<IReadOnlySet<string>> OfUserAsync(
        XsBigDataDbContext db, int userId, string username, CancellationToken ct)
    {
        if (string.Equals(username, BuiltInAdminName, StringComparison.Ordinal))
        {
            return AllSet;
        }

        var roleIds = await db.UserRoles.AsNoTracking()
            .Where(ur => ur.UserId == userId)
            .Select(ur => ur.RoleId)
            .ToListAsync(ct);
        return await OfRolesAsync(db, roleIds, ct);
    }

    /// <summary>给定角色集合所蕴含的权限码并集(用于"落库前预判"与越权判定)。</summary>
    public static Task<IReadOnlySet<string>> OfRolesAsync(
        XsBigDataDbContext db, IEnumerable<int> roleIds, CancellationToken ct)
    {
        var ids = roleIds.Distinct().ToList();
        return ids.Count == 0 ? Task.FromResult(EmptySet) : QueryByRolesAsync(db, ids, ct);
    }

    /// <summary>给定菜单 id 集合所蕴含的权限码并集(仅 F 型且启用中的菜单带码)。</summary>
    public static async Task<IReadOnlySet<string>> OfMenusAsync(
        XsBigDataDbContext db, IEnumerable<int> menuIds, CancellationToken ct)
    {
        var ids = menuIds.Distinct().ToList();
        if (ids.Count == 0)
        {
            return EmptySet;
        }

        var codes = await db.Menus.AsNoTracking()
            .Where(m => ids.Contains(m.Id) && m.State && m.MenuType == MenuType.Button && m.Perms != null)
            .Select(m => m.Perms!)
            .ToListAsync(ct);
        return codes.ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>
    /// 越权判定:目标权限集必须是操作者权限集的子集。
    /// 空集是任意集合的子集,故"新建无角色账号""授权空菜单集"这类操作始终放行。
    /// </summary>
    public static bool CanActOn(IReadOnlySet<string> actor, IReadOnlySet<string> target) =>
        target.IsSubsetOf(actor);

    /// <summary>按角色集合查权限码:角色需启用、菜单需启用、仅 F 型菜单带码。</summary>
    private static async Task<IReadOnlySet<string>> QueryByRolesAsync(
        XsBigDataDbContext db, List<int> roleIds, CancellationToken ct)
    {
        var codes = await db.RoleMenus.AsNoTracking()
            .Where(rm => roleIds.Contains(rm.RoleId) && rm.Role!.State)
            .Select(rm => rm.Menu!)
            .Where(m => m.State && m.MenuType == MenuType.Button && m.Perms != null)
            .Select(m => m.Perms!)
            .ToListAsync(ct);
        return codes.ToHashSet(StringComparer.Ordinal);
    }
}
