namespace XsBigData.Api.Domain.Identity;

/// <summary>
/// 菜单类型,平移老系统 sys_menu 三型:M 目录 / C 页面 / F 按钮。
/// </summary>
public enum MenuType
{
    Directory = 0,

    Page = 1,

    Button = 2,
}

/// <summary>
/// 菜单树节点。F 型节点的 Perms 存全局唯一权限码(如 user:add),
/// 登录时展开进 Cookie claims;路径/组件仅 M/C 型有意义。
/// </summary>
public class Menu
{
    public int Id { get; set; }

    public int? ParentId { get; set; }

    public required string Name { get; set; }

    /// <summary>路由路径(M/C 型),如 /system/user。</summary>
    public string? Path { get; set; }

    /// <summary>组件标识(C 型),对应 web/src/views 下的相对路径,如 system/user/index。</summary>
    public string? Component { get; set; }

    public MenuType MenuType { get; set; }

    /// <summary>权限码(F 型),全局唯一,如 user:add。</summary>
    public string? Perms { get; set; }

    public string? Icon { get; set; }

    /// <summary>是否在侧边栏显示(隐藏的路由仍注册,仅不可见)。</summary>
    public bool Visible { get; set; } = true;

    /// <summary>启用状态(false = 停用,路由不注册)。</summary>
    public bool State { get; set; } = true;

    public int OrderBit { get; set; }

    /// <summary>页面是否 keep-alive。</summary>
    public bool KeepAlive { get; set; }

    public DateTime CreateTime { get; set; }

    public Menu? Parent { get; set; }

    public List<Menu> Children { get; set; } = [];

    public List<RoleMenu> RoleMenus { get; set; } = [];
}
