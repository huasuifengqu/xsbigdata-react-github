namespace XsBigData.Api.Domain.Portal;

/// <summary>门户用户类型(源表 customer_level 三级模型,枚举化)。</summary>
public enum PortalUserLevel
{
    /// <summary>企业。</summary>
    Enterprise = 1,

    /// <summary>个人。</summary>
    Personal = 2,

    /// <summary>专家。</summary>
    Expert = 3,
}

/// <summary>门户账号审核状态(老表 State:注册后须管理端审核通过方可正常使用)。</summary>
public enum PortalUserStatus
{
    /// <summary>审核中。</summary>
    Pending = 0,

    /// <summary>审核通过。</summary>
    Approved = 1,

    /// <summary>审核不通过。</summary>
    Rejected = 2,
}

/// <summary>
/// 门户注册用户(源表 ws_customer_login,46 行;方案 §4.2:与管理端 users 表彻底分家——
/// 独立表 + 独立 Cookie 方案 XS.Portal.Auth,绝不并入管理端账号体系)。
/// 密码 Argon2id 哈希(PasswordHasher 统一入口);历史格式的存量口令在 ResetLegacyPasswordHashes
/// 迁移中批量置空重置,旧口令自迁移起一律失效。
/// </summary>
public class PortalUser
{
    public int Id { get; set; }

    /// <summary>登录名。</summary>
    public required string LoginName { get; set; }

    /// <summary>Argon2id 哈希($argon2id$ PHC 串),永不回传;null = 已被批量重置
    /// (见 ResetLegacyPasswordHashes 迁移),重置后原口令失效,须管理员重新设置。</summary>
    public required string? PasswordHash { get; set; }

    /// <summary>安全戳:改密时轮换,用于吊销此前签发的门户 Cookie。</summary>
    public string SecurityStamp { get; set; } = Guid.NewGuid().ToString("N");

    /// <summary>姓名/联系人。</summary>
    public string? CustomerName { get; set; }

    /// <summary>证件类型(1 身份证等,沿老表整数枚举)。</summary>
    public int IdCardType { get; set; }

    public string IdCardNo { get; set; } = string.Empty;

    public string MobilePhone { get; set; } = string.Empty;

    public string? Email { get; set; }

    /// <summary>用户类型(企业/个人/专家)。</summary>
    public PortalUserLevel Level { get; set; } = PortalUserLevel.Personal;

    /// <summary>公司名称(Level = Enterprise 时填写)。</summary>
    public string? CompanyName { get; set; }

    /// <summary>公司税号。</summary>
    public string? CompanyTaxNo { get; set; }

    /// <summary>企业/个人简介。</summary>
    public string? Bio { get; set; }

    /// <summary>认证照片附件(逗号分隔;P3 接统一附件接口后为附件 URL 列表)。</summary>
    public string? Photos { get; set; }

    public PortalUserStatus Status { get; set; } = PortalUserStatus.Pending;

    /// <summary>审核不通过原因。</summary>
    public string? RejectReason { get; set; }

    /// <summary>审核人(管理端账号 id;门户与管理端不建外键,分家原则)。</summary>
    public int? ReviewedById { get; set; }

    public DateTime CreateTime { get; set; }

    public DateTime UpdateTime { get; set; }

    /// <summary>老库 ws_customer_login.ID(Migrator 一次性导入溯源)。</summary>
    public long? LegacyId { get; set; }
}
