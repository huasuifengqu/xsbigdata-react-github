namespace XsBigData.Api.Domain.Portal;

/// <summary>申报/验收单据状态(源表 State 字符枚举:1审核中 2通过 3撤回 4驳回,枚举化)。</summary>
public enum PortalProjectItemStatus
{
    /// <summary>审核中。</summary>
    Pending = 1,

    /// <summary>审核通过。</summary>
    Approved = 2,

    /// <summary>已撤回。</summary>
    Withdrawn = 3,

    /// <summary>驳回。</summary>
    Rejected = 4,
}

/// <summary>
/// 项目公示(源表 oa_project_public_tbl,9 行;方案 §五-④ 与管理端 OA 项目域合流共用此表)。
/// 公示即"可申报项目":在有效期内的 Active 记录对门户匿名可见,公众据此提交申报。
/// </summary>
public class PortalProjectPublicity
{
    public int Id { get; set; }

    public required string Title { get; set; }

    /// <summary>发布单位/作者。</summary>
    public string? Author { get; set; }

    /// <summary>摘要(列表展示)。</summary>
    public string? Digest { get; set; }

    /// <summary>正文(服务端转义后落库的 HTML;红线同 PortalArticle)。</summary>
    public string ContentHtml { get; set; } = string.Empty;

    /// <summary>封面图(本站上传相对路径,可空)。</summary>
    public string? CoverImage { get; set; }

    /// <summary>原文链接(可空)。</summary>
    public string? SourceUrl { get; set; }

    /// <summary>进行中/已结束(老 State 审核链为内部流程,新模型由管理端直控)。</summary>
    public bool Active { get; set; } = true;

    /// <summary>申报有效期(老 SDate/EDate;null = 不限)。</summary>
    public DateTime? StartDate { get; set; }

    public DateTime? EndDate { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    public DateTime UpdateTime { get; set; }

    /// <summary>老库 oa_project_public_tbl.ID(Migrator 溯源)。</summary>
    public long? LegacyId { get; set; }
}

/// <summary>
/// 项目申报(源表 oa_project_apply_tbl,5 行):公众针对某公示提交,管理端审核;
/// 通过后管理端可在验收管理里对申报录入验收结果(见 PortalProjectAcceptance)。
/// </summary>
public class PortalProjectApply
{
    public int Id { get; set; }

    /// <summary>所申报的公示项目。</summary>
    public int PublicityId { get; set; }

    /// <summary>申报人(门户账号)。</summary>
    public int UserId { get; set; }

    public required string Title { get; set; }

    /// <summary>申报说明。</summary>
    public string? Digest { get; set; }

    /// <summary>附件(本站上传路径,逗号分隔;支持 pdf/doc 文档)。</summary>
    public string? Attachments { get; set; }

    public PortalProjectItemStatus Status { get; set; } = PortalProjectItemStatus.Pending;

    /// <summary>驳回原因(回传申报人)。</summary>
    public string? RejectReason { get; set; }

    /// <summary>审核人(管理端账号 id,不建外键)。</summary>
    public int? ReviewedById { get; set; }

    public DateTime CreateTime { get; set; }

    public DateTime UpdateTime { get; set; }

    /// <summary>老库 oa_project_apply_tbl.ID(Migrator 溯源)。</summary>
    public long? LegacyId { get; set; }

    public PortalProjectPublicity? Publicity { get; set; }

    /// <summary>申报人账号。</summary>
    public PortalUser? User { get; set; }

    /// <summary>验收结果(一申报至多一条,管理端录入)。</summary>
    public PortalProjectAcceptance? Acceptance { get; set; }
}

/// <summary>
/// 项目验收(源表 oa_project_check_accept_tbl,4 行):管理端对已通过的申报录入验收结果,
/// 申报人可在"我的申报/我的验收"里看到结果(门户仅读,方案 §五-④)。
/// </summary>
public class PortalProjectAcceptance
{
    public int Id { get; set; }

    /// <summary>对应的申报单。</summary>
    public int ApplyId { get; set; }

    /// <summary>申报人冗余(列表过滤免联表;与 Apply.UserId 一致)。</summary>
    public int UserId { get; set; }

    /// <summary>验收说明/结论摘要。</summary>
    public required string Digest { get; set; }

    /// <summary>验收通过。</summary>
    public bool Passed { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 oa_project_check_accept_tbl.ID(Migrator 溯源)。</summary>
    public long? LegacyId { get; set; }

    public PortalProjectApply? Apply { get; set; }
}
