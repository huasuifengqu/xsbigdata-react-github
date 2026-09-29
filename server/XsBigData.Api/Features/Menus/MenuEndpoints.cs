using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Menus;

/// <summary>菜单树查询(角色授权页勾选用)。菜单结构由种子维护,不提供界面化增改删。</summary>
public static class MenuEndpoints
{
    public static IEndpointRouteBuilder MapMenuEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/menus", TreeAsync).RequirePermission(AppPermissions.RoleAuth)
            .ProducesEnvelope<List<MenuNode>>();
        return app;
    }

    private static async Task<IResult> TreeAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var menus = await db.Menus.AsNoTracking().ToListAsync(ct);
        return Results.Ok(ApiResponse<List<MenuNode>>.Ok(MenuTree.Build(menus)));
    }
}
