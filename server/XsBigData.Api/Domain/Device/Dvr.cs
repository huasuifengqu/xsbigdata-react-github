using XsBigData.Api.Domain.Archive;

namespace XsBigData.Api.Domain.Device;

/// <summary>
/// 硬盘录像机(原 yw_d_videorecord_tbl)。挂基地,摄像机经 DvrId 挂接。
/// 登录凭据 AES 加密存储(DataProtection),替代老系统明文入库的教训。
/// </summary>
public class Dvr : ILedgerEntity
{
    public int Id { get; set; }

    public required string Name { get; set; }

    public int ModelId { get; set; }

    /// <summary>域名或 IP。</summary>
    public string? DomainIp { get; set; }

    public string? SignalType { get; set; }

    public string? Username { get; set; }

    /// <summary>加密后的登录密码(DataProtection Protect 产物,Base64)。</summary>
    public string? PasswordEnc { get; set; }

    /// <summary>通道数。</summary>
    public int? ChannelCount { get; set; }

    public int? HttpPort { get; set; }

    public int? HttpsPort { get; set; }

    public int? RtspPort { get; set; }

    public int? ServerPort { get; set; }

    /// <summary>平台类型(如 海康/大华,对接 SDK 用)。</summary>
    public string? PlatType { get; set; }

    /// <summary>起始通道号。</summary>
    public int? InitChannelNo { get; set; }

    public int BaseId { get; set; }

    public bool State { get; set; } = true;

    public int SortOrder { get; set; }

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    public DeviceModel? Model { get; set; }

    public Base? Base { get; set; }
}
