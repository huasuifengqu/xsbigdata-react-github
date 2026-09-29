using XsBigData.Api.Domain.Archive;

namespace XsBigData.Api.Domain.Device;

/// <summary>
/// 通讯设备/网关(原 yw_d_commnication_tbl)。不挂地块、挂基地;
/// 老表无 IsOnline 列,CommState 即其通讯状态(运行态)。
/// </summary>
public class CommDevice : ILedgerEntity
{
    public int Id { get; set; }

    public required string Code { get; set; }

    public required string Name { get; set; }

    public int ModelId { get; set; }

    /// <summary>硬件序列号。</summary>
    public string? SerialNumber { get; set; }

    /// <summary>通讯地址码。</summary>
    public string? CodeAddress { get; set; }

    /// <summary>采集间隔(秒)。</summary>
    public int? Interval { get; set; }

    public int BaseId { get; set; }

    /// <summary>通讯状态(运行态,语义由采集侧定义)。</summary>
    public int? CommState { get; set; }

    /// <summary>安装经度(BD-09,老库设备坐标回填;大屏打点优先于基地地址)。</summary>
    public double? Longitude { get; set; }

    /// <summary>安装纬度(BD-09,老库设备坐标回填)。</summary>
    public double? Latitude { get; set; }

    public bool State { get; set; } = true;

    public int SortOrder { get; set; }

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    public DeviceModel? Model { get; set; }

    public Base? Base { get; set; }

    /// <summary>下挂传感器(物联打点按节点聚合,原版 9927 行为:一节点一图标,点击展开节点内传感器)。</summary>
    public ICollection<Sensor> Sensors { get; set; } = new List<Sensor>();
}
