namespace XsBigData.Api.Domain.Device;

/// <summary>
/// 控制命令日志(对齐老库 yw_c_control_log_tbl 语义):页面下发 → 落本表 →
/// Migrator 命令转发作业写老库同名表(老采集机轮询消费) → 回读执行结果回写。
/// ActOrder 沿老系统枚举:AC-OPEN/AC-CLOSE/AC-STOP。
/// </summary>
public class ControlLog
{
    public long Id { get; set; }

    /// <summary>目标控制器 Id(control_devices.id)。</summary>
    public int DeviceId { get; set; }

    /// <summary>指令(AC-OPEN/AC-CLOSE/AC-STOP)。</summary>
    public required string ActOrder { get; set; }

    /// <summary>指令参数(可空)。</summary>
    public string? ActParam { get; set; }

    /// <summary>指令类型(老系统固定 "1" = 手动即时)。</summary>
    public string ActType { get; set; } = "1";

    /// <summary>执行结果(老系统口径:1=成功 7=失败/超时;未执行为空)。</summary>
    public string? ExecuteResult { get; set; }

    /// <summary>下发人。</summary>
    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; } = Infrastructure.BeijingClock.Now;

    /// <summary>老库命令日志 Id，用于精确关联执行结果。</summary>
    public long? LegacyLogId { get; set; }

    /// <summary>转发作业写老库成功的时间(NULL = 待转发)。</summary>
    public DateTime? DispatchedAt { get; set; }

    /// <summary>回读到执行结果的时间。</summary>
    public DateTime? ExecutedAt { get; set; }
}
