namespace XsBigData.Api.Domain.Identity;

/// <summary>
/// 用户账号。密码仅存 BCrypt 哈希(替代老系统 MD5+盐与明文回退比对的教训)。
/// 去租户化指不含单位/公司归属字段;UserBases 是授权数据(可访问哪些基地),非租户归属。
/// </summary>
public class User
{
    public int Id { get; set; }

    public required string Username { get; set; }

    /// <summary>BCrypt 哈希;null = 尚未初始化(bootstrap admin 待首次设置密码,见 AuthEndpoints.Setup)。</summary>
    public required string? PasswordHash { get; set; }

    public required string DisplayName { get; set; }

    /// <summary>
    /// 安全戳:改密 / 停用 / 角色或授权变更时轮换,用于吊销已发出的会话。
    /// Cookie 认证是自治的(服务端无会话存储),这是唯一的吊销手段
    /// (安全审查补充报告 A2、原报告第 3 条)。
    /// </summary>
    public string SecurityStamp { get; set; } = Guid.NewGuid().ToString("N");

    /// <summary>启用状态(false = 禁用,禁用后无法登录)。</summary>
    public bool State { get; set; } = true;

    public string? Remark { get; set; }

    public DateTime CreateTime { get; set; }

    public List<UserRole> UserRoles { get; set; } = [];

    public List<UserBase> UserBases { get; set; } = [];
}
