namespace XsBigData.Api.Domain.Census;

/// <summary>品种类别(原 yf_item_category_tbl):品种分组树,类别下挂品种。</summary>
public class CensusPlantCategory
{
    public int Id { get; set; }

    /// <summary>上级类别(顶层为空)。</summary>
    public int? ParentId { get; set; }

    public required string Name { get; set; }

    /// <summary>叶子类别(品种只能挂在叶子下)。</summary>
    public bool IsLeaf { get; set; } = true;

    public int SortOrder { get; set; }

    public bool State { get; set; } = true;

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 yf_item_category_tbl.ID。</summary>
    public long? LegacyId { get; set; }

    public CensusPlantCategory? Parent { get; set; }
}

/// <summary>品种库(原 yf_plant_item_tbl):普查品种档案,大屏"按品种产量/产值"按此聚合。</summary>
public class CensusPlantItem
{
    public int Id { get; set; }

    public required string Name { get; set; }

    public string? Image { get; set; }

    /// <summary>所属类别。</summary>
    public int? CategoryId { get; set; }

    /// <summary>基准年度(可空 = 不限年度)。</summary>
    public int? Year { get; set; }

    /// <summary>产值(万)/产量(吨)与各自单位。</summary>
    public long? OutputValue { get; set; }

    public long? Yield { get; set; }

    public string? UnitValue { get; set; }

    public string? UnitYield { get; set; }

    public int SortOrder { get; set; }

    public bool State { get; set; } = true;

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 yf_plant_item_tbl.ID。</summary>
    public long? LegacyId { get; set; }

    public CensusPlantCategory? Category { get; set; }
}
