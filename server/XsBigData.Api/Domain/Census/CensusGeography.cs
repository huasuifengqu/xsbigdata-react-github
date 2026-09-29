namespace XsBigData.Api.Domain.Census;

/// <summary>
/// 普查地理域(原 yf_geographyinfo_tbl):锡山区/产业园/各镇两级树。
/// BI 统计按此聚合面积/产量/产值;LegacyId 为老库主键,一次性导入溯源与幂等去重用。
/// </summary>
public class CensusGeography
{
    public int Id { get; set; }

    /// <summary>上级地理域(顶层为空)。</summary>
    public int? ParentId { get; set; }

    public required string Name { get; set; }

    /// <summary>区域面积(亩)。</summary>
    public long Area { get; set; }

    /// <summary>介绍图文。</summary>
    public string? Content { get; set; }

    public string? ImageId { get; set; }

    public int SortOrder { get; set; }

    public bool State { get; set; } = true;

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 yf_geographyinfo_tbl.ID。</summary>
    public long? LegacyId { get; set; }

    public CensusGeography? Parent { get; set; }
}
