namespace XsBigData.Api.Domain.Device;

/// <summary>
/// 设备用途类别,平移老系统 Category 数值语义(下拉/查询过滤用)。
/// </summary>
public enum DeviceCategory
{
    Sensor = 1,

    Controller = 2,

    Comm = 3,

    Dvr = 4,

    Camera = 5,
}

/// <summary>
/// 设备型号(原 yw_d_devicemodel_tbl)。Formula/Range 系列供传感器读数换算与阈值校验。
/// </summary>
public class DeviceModel : ILedgerEntity
{
    public int Id { get; set; }

    public required string Name { get; set; }

    public DeviceCategory Category { get; set; }

    /// <summary>所属设备类别(仅传感器/控制器型号有值)。</summary>
    public int? ClassId { get; set; }

    /// <summary>信号类型(如 RS485/模拟量)。</summary>
    public string? SignalType { get; set; }

    /// <summary>读数换算公式(传感器流水计算用)。</summary>
    public string? Formula { get; set; }

    public double? RangeMax { get; set; }

    public double? RangeMin { get; set; }

    public double? ParamValue { get; set; }

    /// <summary>数据单位(类别未配置时的兜底)。</summary>
    public string? DataUnit { get; set; }

    public string? Supplier { get; set; }

    public bool State { get; set; } = true;

    public int SortOrder { get; set; }

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    public DeviceClass? Class { get; set; }
}
