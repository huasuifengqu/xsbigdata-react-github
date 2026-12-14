using XsBigData.Api.Domain.Archive;

namespace XsBigData.Api.Domain.Device;

/// <summary>控制器(原 yw_d_controller_tbl)。OnOff/OnlineState 为运行态,台账 CRUD 不可写。</summary>
public class ControlDevice : ILedgerEntity
{
    public int Id { get; set; }

    public required string Code { get; set; }

    public required string Name { get; set; }

    public int ModelId { get; set; }

    public int? CommDeviceId { get; set; }

    /// <summary>老台账直接登记的所属企业。只用于业务归属，通信链路和数据授权仍以节点为准。</summary>
    public int? SourceBaseId { get; set; }

    public Base? SourceBase { get; set; }

    public int? PortNum { get; set; }

    /// <summary>行程操作描述(如 开/关/停)。</summary>
    public string? TravelOperation { get; set; }

    /// <summary>行程时间(秒)。</summary>
    public int? TravelTime { get; set; }

    /// <summary>行程编码(下位机指令码)。</summary>
    public string? TraveCode { get; set; }

    public int? PlotId { get; set; }

    /// <summary>安装经度(BD-09,老库设备坐标回填;大屏打点优先于地块坐标)。</summary>
    public double? Longitude { get; set; }

    /// <summary>安装纬度(BD-09,老库设备坐标回填)。</summary>
    public double? Latitude { get; set; }

    /// <summary>开关状态(运行态)。</summary>
    public bool OnOff { get; set; }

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
