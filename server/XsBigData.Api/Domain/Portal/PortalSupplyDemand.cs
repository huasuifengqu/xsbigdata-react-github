namespace XsBigData.Api.Domain.Portal;

/// <summary>供需分类(沿老门户六级 tab + 其他;一处定义,前后端共用语义)。</summary>
public enum PortalSupplyCategory
{
    /// <summary>土地。</summary>
    Land = 1,

    /// <summary>农资。</summary>
    FarmInput = 2,

    /// <summary>产品。</summary>
    Product = 3,

    /// <summary>物流。</summary>
    Logistics = 4,

    /// <summary>人力。</summary>
    Labor = 5,

    /// <summary>农机。</summary>
    Machinery = 6,

    /// <summary>其他。</summary>
    Other = 7,
}

/// <summary>供需信息状态:先审后显(方案 §三-3 公网安全基线;老后台"留言有进无出"不重演)。</summary>
public enum PortalSupplyStatus
{
    /// <summary>待审核(公开列表不可见)。</summary>
    PendingReview = 0,

    /// <summary>已发布(公开可见)。</summary>
    Published = 1,

    /// <summary>审核不通过(发布者可见原因)。</summary>
    Rejected = 2,

    /// <summary>已撤销(发布者主动下架)。</summary>
    Withdrawn = 3,
}

/// <summary>
/// 门户供需信息(源表 ws_publishinfo_tbl,15 行;方案 §五-③ 六分类供需对接)。
/// 联系方式为发布者自愿公开字段;审核不通过原因回传发布者本人。
/// </summary>
public class PortalSupplyDemand
{
    public int Id { get; set; }

    /// <summary>发布者(门户账号;删除用户由业务层先行处理其信息,Restrict 兜底)。</summary>
    public int UserId { get; set; }

    public PortalSupplyCategory Category { get; set; } = PortalSupplyCategory.Other;

    /// <summary>标题(列表/详情首行)。</summary>
    public required string Title { get; set; }

    /// <summary>正文描述(纯文本,模板插值自动转义,不经 v-html)。</summary>
    public required string Content { get; set; }

    /// <summary>联系人(缺省用账号姓名)。</summary>
    public string? ContactName { get; set; }

    public required string ContactPhone { get; set; }

    /// <summary>图片(本站上传路径,逗号分隔,≤6 张;见 PortalSupplyRules)。</summary>
    public string? Images { get; set; }

    public PortalSupplyStatus Status { get; set; } = PortalSupplyStatus.PendingReview;

    /// <summary>审核不通过原因(仅发布者与管理端可见)。</summary>
    public string? RejectReason { get; set; }

    /// <summary>审核人(管理端账号 id,不建外键)。</summary>
    public int? ReviewedById { get; set; }

    public DateTime CreateTime { get; set; }

    public DateTime UpdateTime { get; set; }

    /// <summary>老库 ws_publishinfo_tbl.ID(Migrator 一次性导入溯源)。</summary>
    public long? LegacyId { get; set; }

    public PortalUser? User { get; set; }
}
