using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection;

namespace XsBigData.Api.Infrastructure;

public static class PermissionExtensions
{
    /// <summary>
    /// 按权限码保护端点:策略名即权限码(启动时由 MapPermissionPolicies 批量注册)。
    /// 用法:app.MapGet(...).RequirePermission(AppPermissions.UserList);
    /// </summary>
    public static TBuilder RequirePermission<TBuilder>(this TBuilder builder, string permission)
        where TBuilder : IEndpointConventionBuilder
        => builder.RequireAuthorization(permission);

    /// <summary>
    /// 程序性校验当前用户是否持有某权限码(M-9):端点级静态保护用 RequirePermission;
    /// 需按请求内容分支选码(如同一端点启用只查 :enable、禁用再查 :disable)时用本扩展,
    /// 端点作者不再直接依赖 IAuthorizationService。
    /// </summary>
    public static async Task<bool> HasPermissionAsync(this HttpContext http, string permission)
    {
        var authService = http.RequestServices.GetRequiredService<IAuthorizationService>();
        return (await authService.AuthorizeAsync(http.User, null, permission)).Succeeded;
    }

    /// <summary>程序性校验任一权限码通过(OR 语义,与 RequireClaim 多值/下拉复合策略一致)。</summary>
    public static async Task<bool> HasAnyPermissionAsync(this HttpContext http, params string[] permissions)
    {
        foreach (var permission in permissions)
        {
            if (await http.HasPermissionAsync(permission))
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>把权限码注册表逐码注册为同名授权策略(claim 断言)。</summary>
    public static AuthorizationBuilder MapPermissionPolicies(this AuthorizationBuilder builder)
    {
        foreach (var code in AppPermissions.All)
        {
            builder.AddPolicy(code, policy => policy.RequireClaim(AppPermissions.ClaimType, code));
        }

        // 安全审查补充报告 B4:下拉数据端点的复合授权。
        // RequireClaim 传多值是 OR 语义(拥有其中任一码即通过),正好表达"任一消费方页面权限即可"。
        // 2026-09-28(B14):设备类别下拉改挂本复合策略——原挂 deviceModel:list 过窄
        //(持 sensor:list 等台账权限的表单拿不到类别下拉),设备类别页自身(deviceClass:list)也纳入
        builder.AddPolicy(AppPermissions.DropdownPolicies.LedgerDevices, p => p.RequireClaim(
            AppPermissions.ClaimType,
            AppPermissions.SensorList, AppPermissions.ControllerList, AppPermissions.CommList,
            AppPermissions.DvrList, AppPermissions.CameraList, AppPermissions.DeviceModelList,
            AppPermissions.DeviceClassList));

        builder.AddPolicy(AppPermissions.DropdownPolicies.LedgerArchives, p => p.RequireClaim(
            AppPermissions.ClaimType,
            AppPermissions.BaseList, AppPermissions.PlotList, AppPermissions.SensorList,
            AppPermissions.ControllerList, AppPermissions.CommList, AppPermissions.DvrList,
            AppPermissions.CameraList));

        builder.AddPolicy(AppPermissions.DropdownPolicies.CensusCatalogs, p => p.RequireClaim(
            AppPermissions.ClaimType,
            AppPermissions.CensusEntityList, AppPermissions.CensusSurveyList, AppPermissions.CensusCatalogList));

        return builder;
    }
}
