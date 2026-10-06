using System.ComponentModel.DataAnnotations;

namespace XsBigData.Api.Domain.Identity;

/// <summary>
/// 用户账号。密码仅存 Argon2id 哈希(内存困难型 KDF,统一走 PasswordHasher)。
/// 去租户化指不含单位/公司归属字段;UserBases 是授权数据(可访问哪些基地),非租户归属。
/// </summary>
public class User
{
    public int Id { get; set; }

    public required string Username { get; set; }

    /// <summary>Argon2id 哈希($argon2id$ PHC 串);null = 尚未初始化或已被重置
    /// (bootstrap admin 待首次设置密码,见 AuthEndpoints.Setup;存量哈希批量重置见
    /// ResetLegacyPasswordHashes 迁移)。</summary>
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

    /// <summary>
    /// 两步验证(TOTP,RFC 6238)的 seed,经 Data Protection 以独立用途串密文落库(可逆——
    /// TOTP 校验需明文重算),Base64 形态。null = 未启用两步验证;绑定即开启,
    /// 无独立布尔位,杜绝「开着但未绑定」的中间态。自助关闭与管理员重置密码时清空。
    /// </summary>
    [MaxLength(512)]
    public string? TwoFactorSecret { get; set; }

    /// <summary>
    /// 恢复码清单(jsonb),映射 [{"h":"&lt;规范化形态 SHA256 十六进制&gt;","u":false},…] ×10:
    /// h = 摘要(高熵一次性随机串只存摘要不落明文),u = 已消费标记。与 TwoFactorSecret 同生共死
    /// (关闭两步验证/重置密码时一并清空)。消费走 CAS 单语句(WHERE 原串全等)仲裁并发双花。
    /// </summary>
    public string? RecoveryCodes { get; set; }

    public string? Remark { get; set; }

    public DateTime CreateTime { get; set; }

    public List<UserRole> UserRoles { get; set; } = [];

    public List<UserBase> UserBases { get; set; } = [];
}
