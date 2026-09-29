using XsBigData.Api.Domain.Archive;

namespace XsBigData.Api.Domain.Device;

/// <summary>
/// 设备在线状态,平移老系统 IsOnline 数值语义。
/// 运行态字段:由后续采集/巡检任务更新,台账 CRUD 不可写。
/// </summary>
public enum DeviceOnlineState
{
    Online = 1,

    Alarm = 2,

    Offline = 3,
}

/// <summary>传感器(原 yw_d_sensor_tbl)。</summary>
public class Sensor : ILedgerEntity
{
    public int Id { get; set; }

    /// <summary>设备编号(全域唯一,查询/对接用)。</summary>
    public required string Code { get; set; }

    public required string Name { get; set; }

    public int ModelId { get; set; }

    /// <summary>挂接通讯设备(可空 = 直连)。</summary>
    public int? CommDeviceId { get; set; }

    /// <summary>通讯口/通道号。</summary>
    public int? PortNum { get; set; }

    /// <summary>读数校正系数。</summary>
    public double? CorrectValue { get; set; }

    /// <summary>挂接地块(可空 = 未挂接)。</summary>
    public int? PlotId { get; set; }

    /// <summary>报警上限/下限(阈值)。</summary>
    public double? UpLimit { get; set; }

    public double? DownLimit { get; set; }

    /// <summary>告警开关(设备级,关闭则该传感器不参与阈值告警评估;评估逻辑见 AlertEvaluationService)。</summary>
    public bool AlertEnabled { get; set; } = true;

    public DeviceOnlineState OnlineState { get; set; } = DeviceOnlineState.Online;

    public bool State { get; set; } = true;

    public int SortOrder { get; set; }

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    public DeviceModel? Model { get; set; }

    public CommDevice? CommDevice { get; set; }

    public Plot? Plot { get; set; }
}
