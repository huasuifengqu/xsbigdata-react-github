namespace XsBigData.Api.Domain.Identity;

/// <summary>
/// 角色 = 一组菜单授权(经 RoleMenu);功能可见性唯一来源。
/// 菜单授权与数据范围分离:DataScopeAll 是全域数据开关,不勾选时其用户按 UserBase 基地关联圈数据。
/// </summary>
public class Role
{
    public int Id { get; set; }

    public required string Name { get; set; }

    public string? Remark { get; set; }

    public bool State { get; set; } = true;

    /// <summary>全域数据开关(true = 该角色用户无视基地关联,可见全部基地业务数据;超管角色恒为 true)。</summary>
    public bool DataScopeAll { get; set; }

    public DateTime CreateTime { get; set; }

    public List<UserRole> UserRoles { get; set; } = [];

    public List<RoleMenu> RoleMenus { get; set; } = [];
}
