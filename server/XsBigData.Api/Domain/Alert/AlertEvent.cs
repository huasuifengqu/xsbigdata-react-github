namespace XsBigData.Api.Domain.Alert;

/// <summary>
/// 告警目标设备类型(通用多态引用,不绑死 DeviceModel.Category——农机/摄像头等
/// 异构设备的告警走同一张事件表;AgriMachine 为预留值,暂无对应实体)。
/// </summary>
public enum AlertTargetType
{
    Sensor = 1,

    Controller = 2,

    Camera = 3,

    /// <summary>无人农机(预留,实体与评估器随业务模块加入)。</summary>
    AgriMachine = 4,

    /// <summary>同步管道(Migrator daemon 的 ETL 健康告警;TargetId 恒为 0,指纹存 Memo,与 Migrator 直写约定一致)。</summary>
    Sync = 5,
}

/// <summary>告警类型(本期仅阈值两类;离线/故障为后续扩展预留)。</summary>
public enum AlertType
{
    /// <summary>超上限。</summary>
    OverUpper = 1,

    /// <summary>超下限。</summary>
    BelowLower = 2,

    /// <summary>离线(预留)。</summary>
    Offline = 3,

    /// <summary>故障(预留)。</summary>
    Fault = 4,
}

/// <summary>通知状态(Skipped = 渠道未启用/未配置,降级记日志)。</summary>
public enum AlertNotifyState
{
    Pending = 0,

    Sent = 1,

    Failed = 2,

    Skipped = 3,
}

/// <summary>
/// 告警事件流水(按 OccurredAt 做 PG 原生 RANGE 月分区,模式同 sensor_readings,
/// 参考库 DotNet10/EFCore10-Npgsql.md §4)。数据面流水表,不带台账标准尾巴(sensor_readings 先例);
/// Target 为多态引用,不建 FK(唯一豁免"FK 一律 Restrict"约定的点),
/// TargetName/Value/Threshold 均为触发时刻快照,保证设备改名/删除后事件仍可读。
/// </summary>
public class AlertEvent
{
    public long Id { get; set; }

    public AlertTargetType TargetType { get; set; }

    public int TargetId { get; set; }

    /// <summary>设备名称快照。</summary>
    public required string TargetName { get; set; }

    public AlertType AlertType { get; set; }

    /// <summary>触发读数快照(离线类告警为空)。</summary>
    public double? Value { get; set; }

    /// <summary>触发阈值快照。</summary>
    public double? Threshold { get; set; }

    /// <summary>通知文本快照(与短信/站内信内容一致)。</summary>
    public string? Content { get; set; }

    /// <summary>告警发现时刻(评估时刻,分区键;静默期去重亦基于此列,北京时间语义)。</summary>
    public DateTime OccurredAt { get; set; }

    public AlertNotifyState NotifyState { get; set; } = AlertNotifyState.Pending;

    public string? NotifyError { get; set; }

    public DateTime? NotifiedAt { get; set; }

    /// <summary>是否已读(值守确认;单园区全局语义,操作人走审计追溯)。仅表达"人看过",与恢复语义分离(审查 P-7)。</summary>
    public bool IsRead { get; set; }

    public DateTime? ReadAt { get; set; }

    /// <summary>
    /// 恢复时刻(审查 P-7):同步管道告警恢复正常时由 Migrator 写入,与人工"已读"彻底分离——
    /// 运维标读不再影响 Migrator 的告警去重(原先去重条件用 is_read,标读即失效);
    /// NULL = 问题仍在持续。人工处理的告警不写本列(恢复语义仅同步管道使用)。
    /// </summary>
    public DateTime? ResolvedAt { get; set; }

    public string? Memo { get; set; }
}
