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

    /// <summary>
    /// 转发方已消费本命令的唯一发送资格(老库写入前持久化)。一旦置位,任何 Relay 实例
    /// 都不得再次发送,结果不明时只能转待核对(S4-02 保守路径)。
    /// </summary>
    public DateTime? DispatchingAt { get; set; }

    /// <summary>
    /// 待核对原因:非空表示老库是否已接单无法自证,设备保持挂起,等待授权裁定
    /// (S4-01/S4-02)。兼容旧写入方:本列仅由新 Relay/裁定接口维护。
    /// </summary>
    public string? DispatchHoldReason { get; set; }

    /// <summary>升级/冲突处置时间:同设备存在多条在途命令时,被保留的那条之外置位。</summary>
    public DateTime? SupersededAt { get; set; }

    /// <summary>冲突处置保留的命令 Id(被保留的最新在途命令)。</summary>
    public long? SupersededBy { get; set; }

    /// <summary>冲突处置依据(升级期重复在途命令的逐设备处置记录)。</summary>
    public string? SupersedeReason { get; set; }

    /// <summary>裁定人。</summary>
    public int? ReconciledBy { get; set; }

    /// <summary>裁定时间。</summary>
    public DateTime? ReconciledAt { get; set; }

    /// <summary>裁定依据(现场证据、回执截图编号等,必填留痕)。</summary>
    public string? ReconcileBasis { get; set; }

    /// <summary>
    /// 派发状态(数据库生成列,唯一真源是既有兼容列):pending → dispatching → dispatched →
    /// unverified/closed/superseded。保持生成列可让旧写入方(旧 API/旧 Relay)只更新
    /// dispatched_at/executed_at 时状态自动跟随,无需双写。
    /// </summary>
    public string DispatchState { get; private set; } = ValveCommandStates.Pending;
}
