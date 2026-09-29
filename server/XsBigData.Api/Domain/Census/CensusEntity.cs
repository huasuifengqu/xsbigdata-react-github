namespace XsBigData.Api.Domain.Census;

/// <summary>
/// 经营主体档案(原 yf_businessentity_tbl,36 列裁掉租户/冗余):大屏经营主体分布、中心地图打点、
/// 核心主体名录的数据源。四组产量/产值/销量数字与单位直接存显示值(单位不再走字典 key)。
/// </summary>
public class CensusEntity
{
    public int Id { get; set; }

    public required string Name { get; set; }

    /// <summary>所在地理域。</summary>
    public int? GeographyId { get; set; }

    /// <summary>产业(粮油/蔬菜/茶果/花卉/水产/种业/中药等)。</summary>
    public string? Industry { get; set; }

    /// <summary>主体类型(高新企业/龙头企业等)。</summary>
    public string? EntityType { get; set; }

    /// <summary>种植品种(自由文本)。</summary>
    public string? Varieties { get; set; }

    /// <summary>经营面积(亩)。</summary>
    public long? Area { get; set; }

    public string? LegalPerson { get; set; }

    public string? Address { get; set; }

    public string? Lat { get; set; }

    public string? Lon { get; set; }

    public string? Brand { get; set; }

    public string? Authentication { get; set; }

    public string? Level { get; set; }

    public string? FarmCode { get; set; }

    public string? AwardingBodies { get; set; }

    public string? ShowTime { get; set; }

    /// <summary>介绍图文。</summary>
    public string? Content { get; set; }

    /// <summary>图片(导入时解析为可访问 URL 列表,逗号分隔)。</summary>
    public string? Images { get; set; }

    /// <summary>种子产量/产品产量/种子销量/产品销量(单位各随列)。</summary>
    public long? SeedYieldTotal { get; set; }

    public long? ProductYieldTotal { get; set; }

    public long? SeedSaleNumTotal { get; set; }

    public long? ProductSaleNumTotal { get; set; }

    /// <summary>种子/产品销售额(万)。</summary>
    public long? SeedSaleMoneyTotal { get; set; }

    public long? ProductSaleMoneyTotal { get; set; }

    public string? SeedYieldUnit { get; set; }

    public string? ProductYieldUnit { get; set; }

    public string? SeedSaleNumUnit { get; set; }

    public string? ProductSaleNumUnit { get; set; }

    public int SortOrder { get; set; }

    public bool State { get; set; } = true;

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 yf_businessentity_tbl.ID。</summary>
    public long? LegacyId { get; set; }

    public CensusGeography? Geography { get; set; }
}
