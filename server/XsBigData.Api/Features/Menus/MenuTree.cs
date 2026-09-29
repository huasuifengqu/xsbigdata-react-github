using XsBigData.Api.Domain.Identity;

namespace XsBigData.Api.Features.Menus;

/// <summary>菜单树节点(响应 DTO,供 /api/auth/me 与角色授权共用)。</summary>
public sealed record MenuNode(
    int Id,
    int? ParentId,
    string Name,
    string? Path,
    string? Component,
    MenuType MenuType,
    string? Perms,
    string? Icon,
    bool Visible,
    bool State,
    int OrderBit,
    bool KeepAlive,
    List<MenuNode> Children);

public static class MenuTree
{
    /// <summary>把扁平菜单集合按 ParentId 组装为森林,保持 OrderBit 升序。</summary>
    public static List<MenuNode> Build(IEnumerable<Menu> menus)
    {
        var nodes = menus
            .OrderBy(m => m.OrderBit)
            .ThenBy(m => m.Id)
            .Select(m => new MenuNode(
                m.Id, m.ParentId, m.Name, m.Path, m.Component, m.MenuType,
                m.Perms, m.Icon, m.Visible, m.State, m.OrderBit, m.KeepAlive, []))
            .ToDictionary(n => n.Id);

        var roots = new List<MenuNode>();
        foreach (var node in nodes.Values.OrderBy(n => n.OrderBit).ThenBy(n => n.Id))
        {
            if (node.ParentId is { } pid && nodes.TryGetValue(pid, out var parent))
            {
                parent.Children.Add(node);
            }
            else
            {
                roots.Add(node);
            }
        }

        return roots;
    }
}
