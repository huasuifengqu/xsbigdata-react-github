using XsBigData.Api.Domain.Archive;

namespace XsBigData.Api.Domain.Device;

/// <summary>摄像机(原 yw_d_camera_tbl)。挂地块 + 挂 DVR;VideoUrl 可空(由 DVR 派生)。</summary>
public class Camera : ILedgerEntity
{
    public int Id { get; set; }

    public required string Name { get; set; }

    public int ModelId { get; set; }

    /// <summary>所属硬盘录像机(可空 = 直连 IPC)。</summary>
    public int? DvrId { get; set; }

    /// <summary>通道号(DVR 上的第几路)。</summary>
    public int? ChannelNo { get; set; }

    /// <summary>拉流地址(可空)。</summary>
    public string? VideoUrl { get; set; }

    public int? PlotId { get; set; }

    /// <summary>设备编号(对接用,老系统 deviceNumber)。</summary>
    public string? DeviceNumber { get; set; }

    /// <summary>安装经度(BD-09,老库设备坐标回填;大屏打点优先于地块坐标)。</summary>
    public double? Longitude { get; set; }

    /// <summary>安装纬度(BD-09,老库设备坐标回填)。</summary>
    public double? Latitude { get; set; }

    public bool State { get; set; } = true;

    public int SortOrder { get; set; }

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    public DeviceModel? Model { get; set; }

    public Dvr? Dvr { get; set; }

    public Plot? Plot { get; set; }
}
