namespace XsBigData.Api.Domain.Archive;

/// <summary>
/// 地块档案(原老系统 48 个基础地块/区域,设备挂接层)。
/// 普查类定制字段(树种/树龄等)未迁移,BI 需要时再加列。
/// </summary>
public class Plot
{
    public int Id { get; set; }

    public int BaseId { get; set; }

    public required string Name { get; set; }

    /// <summary>用途(如 种植/养殖/办公)。</summary>
    public string? Usage { get; set; }

    /// <summary>面积(亩)。</summary>
    public double? Acreage { get; set; }

    public double? CenterLng { get; set; }

    public double? CenterLat { get; set; }

    /// <summary>是否纳入监控大屏。</summary>
    public bool IsMonitor { get; set; }

    public bool State { get; set; } = true;

    public int SortOrder { get; set; }

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    public Base? Base { get; set; }
}
