namespace XsBigData.Api.Domain.Device;

/// <summary>
/// 设备类别(原 yw_d_deviceclass_tbl,两层树)。BI 分组统计与传感器数据单位依赖此表。
/// </summary>
public class DeviceClass
{
    public int Id { get; set; }

    public required string Name { get; set; }

    /// <summary>父类别(可空 = 顶层)。</summary>
    public int? ParentId { get; set; }

    /// <summary>数据单位(如 ℃、%、土壤湿度),传感器类别的关键属性。</summary>
    public string? DataUnit { get; set; }

    public bool State { get; set; } = true;

    public int SortOrder { get; set; }

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    public DeviceClass? Parent { get; set; }

    public List<DeviceClass> Children { get; set; } = [];
}
