namespace XsBigData.Api.Domain.Census;

/// <summary>年度统计属性(原 yf_geography_propertyinfo_tbl):镇域 × 产业 × 年度的面积/产量/产值。</summary>
public class CensusAnnualStat
{
    public int Id { get; set; }

    /// <summary>所属地理域。</summary>
    public int? GeographyId { get; set; }

    /// <summary>产业(字典:粮油/蔬菜/茶果/花卉/水产/种业/中药等)。</summary>
    public required string Industry { get; set; }

    public int Year { get; set; }

    /// <summary>产值(万)。</summary>
    public long OutputValue { get; set; }

    /// <summary>产量(吨)。</summary>
    public long Yield { get; set; }

    /// <summary>面积(亩)。</summary>
    public long Area { get; set; }

    public int SortOrder { get; set; }

    public bool State { get; set; } = true;

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 yf_geography_propertyinfo_tbl.ID。</summary>
    public long? LegacyId { get; set; }

    public CensusGeography? Geography { get; set; }
}

/// <summary>产业面积(原 yf_industrialarea_tbl):镇域 × 产业的当前面积,大屏"产业面积"直读。</summary>
public class CensusIndustrialArea
{
    public int Id { get; set; }

    public int? GeographyId { get; set; }

    public required string Industry { get; set; }

    /// <summary>面积(亩)。</summary>
    public long Area { get; set; }

    public int SortOrder { get; set; }

    public bool State { get; set; } = true;

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 yf_industrialarea_tbl.ID。</summary>
    public long? LegacyId { get; set; }

    public CensusGeography? Geography { get; set; }
}

/// <summary>品种普查(原 yf_assortmentcensus_tbl):镇域 × 品种 × 年度的三项数字。</summary>
public class CensusVarietySurvey
{
    public int Id { get; set; }

    public int? GeographyId { get; set; }

    /// <summary>普查品种。</summary>
    public int? PlantItemId { get; set; }

    public required string Industry { get; set; }

    public int Year { get; set; }

    public long OutputValue { get; set; }

    public long Yield { get; set; }

    public long Area { get; set; }

    public int SortOrder { get; set; }

    public bool State { get; set; } = true;

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 yf_assortmentcensus_tbl.ID。</summary>
    public long? LegacyId { get; set; }

    public CensusGeography? Geography { get; set; }

    public CensusPlantItem? PlantItem { get; set; }
}

/// <summary>土地占比(原 yf_proportionoperatingland_tbl):按镇名的经营土地占比,大屏"土地占比"直读。</summary>
public class CensusLandProportion
{
    public int Id { get; set; }

    /// <summary>镇名(老表即以名称为维度,不挂地理域外键)。</summary>
    public required string TownName { get; set; }

    /// <summary>面积(亩)。</summary>
    public long Area { get; set; }

    public int SortOrder { get; set; }

    public bool State { get; set; } = true;

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 yf_proportionoperatingland_tbl.ID。</summary>
    public long? LegacyId { get; set; }
}

/// <summary>产值排行(原 yf_industrialoutputranking_tbl):按产业的手维护排行值。</summary>
public class CensusOutputRanking
{
    public int Id { get; set; }

    public required string Industry { get; set; }

    /// <summary>产值(万)。</summary>
    public long OutputValue { get; set; }

    public int SortOrder { get; set; }

    public bool State { get; set; } = true;

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 yf_industrialoutputranking_tbl.ID。</summary>
    public long? LegacyId { get; set; }
}
