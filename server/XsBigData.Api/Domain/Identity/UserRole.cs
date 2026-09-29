namespace XsBigData.Api.Domain.Identity;

/// <summary>用户-角色多对多。</summary>
public class UserRole
{
    public int UserId { get; set; }

    public int RoleId { get; set; }

    public User? User { get; set; }

    public Role? Role { get; set; }
}
