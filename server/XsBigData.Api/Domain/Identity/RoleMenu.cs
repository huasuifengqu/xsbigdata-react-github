namespace XsBigData.Api.Domain.Identity;

/// <summary>角色-菜单授权多对多(M/C/F 全树勾选)。</summary>
public class RoleMenu
{
    public int RoleId { get; set; }

    public int MenuId { get; set; }

    public Role? Role { get; set; }

    public Menu? Menu { get; set; }
}
