namespace XsBigData.Api.Domain.System;

/// <summary>
/// 系统设置(通用键值表):外部服务地址等运行期可维护的配置。
/// 选 string 主键而非 int Id:键即语义,天然唯一,免一层间接。
/// 预置键见 SettingEndpoints(external.bi9930 / external.insect / external.huace)。
/// </summary>
public class SystemSetting
{
    /// <summary>设置键(主键,如 external.bi9930)。</summary>
    public required string Key { get; set; }

    /// <summary>设置值(如外部服务 base url)。</summary>
    public string? Value { get; set; }

    public string? Memo { get; set; }

    public int? UpdaterId { get; set; }

    public DateTime UpdateTime { get; set; }
}
