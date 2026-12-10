namespace XsBigData.Api.Domain.Alert;

/// <summary>
/// 告警通知任务状态(审查修复 2026-12-10 P2-1)。
/// 通知从"评估后直接发、失败即终态"改为"事件提交时同步落任务 → 发送方原子领取 → 按结果分类落终态",
/// 让漏发可重试、并发不重发、网关结果未知时不盲目重发。
/// </summary>
public enum AlertNotificationTaskState
{
    /// <summary>待发送(事件落库时同步创建;尚未被领取)。</summary>
    Pending = 0,

    /// <summary>已领取、发送中(租约过期后按渠道幂等能力处理)。</summary>
    Claimed = 1,

    /// <summary>发送成功。</summary>
    Sent = 2,

    /// <summary>可重试失败(超时/5xx/网络):按退避策略重排,达上限转 <see cref="PermanentFailure"/>。</summary>
    RetryableFailure = 3,

    /// <summary>永久失败(4xx/配置错误/重试耗尽):不再重发,人工介入。</summary>
    PermanentFailure = 4,

    /// <summary>结果未知(网关已受理但本地未确认/响应超时但可能已送达):不自动重发,避免重复短信。</summary>
    Unknown = 5,

    /// <summary>渠道未启用/未配置,任务不发送。</summary>
    Skipped = 6,
}

/// <summary>
/// 告警通知任务(审查修复 2026-12-10 P2-1)。
/// <para>原实现把通知状态直接记在 alert_events 上,存在三处缺口:① 短信失败写 Failed 后补发轮次不再
/// 选中(漏发);② 通知在评估锁释放后发送、发送前没有持久化领取动作,后台评估与人工评估可能选中
/// 同一批待补发记录(重复);③ 网关已受理但本地状态未写回时仍会重发(重复)。</para>
/// <para>本表把"发过一次"变成可仲裁的事实:事件提交时按 (事件, 渠道, 收件人) 幂等落任务,
/// 发送方经 <c>FOR UPDATE SKIP LOCKED</c> 原子领取并记租约与尝试次数,发送结果按
/// 可重试/永久/未知三分类落终态。同一事件同一收件人至多一条任务(唯一索引),天然防重。</para>
/// <para>alert_events.notify_state 保留为事件级聚合视图(前端消费口径不变),由本表任务终态汇总回写。</para>
/// </summary>
public class AlertNotificationTask
{
    public long Id { get; set; }

    /// <summary>关联告警事件 id(alert_events.id;不建 FK——事件表按月分区且会归档分离)。</summary>
    public long EventId { get; set; }

    /// <summary>关联事件的分区键(冗余存储:回写聚合状态时携带,触发分区裁剪)。</summary>
    public DateTime EventOccurredAt { get; set; }

    /// <summary>渠道标识(与 <c>IAlertNotifier.Channel</c> 一致,如 sms)。</summary>
    public required string Channel { get; set; }

    /// <summary>收件人(手机号等);按收件人拆行,部分失败只重发失败的那几个。</summary>
    public required string Recipient { get; set; }

    /// <summary>通知文本快照(与事件 Content 一致;任务自包含,重发不必回查事件表)。</summary>
    public required string Content { get; set; }

    public AlertNotificationTaskState State { get; set; } = AlertNotificationTaskState.Pending;

    /// <summary>已尝试次数(每次准备发送时 +1;可重试失败达上限后转永久失败)。</summary>
    public int Attempts { get; set; }

    /// <summary>下次可领取时刻(退避重排;Pending 任务为创建时刻)。</summary>
    public DateTime NextAttemptAt { get; set; }

    /// <summary>租约到期时刻(Claimed 态持有;过期后其他发送方可回收并处理)。</summary>
    public DateTime? LeaseUntil { get; set; }

    /// <summary>领取标识(领取方写入,回写终态时校验,防租约过期后被他人领取却由旧持有者回写)。</summary>
    public string? LeaseToken { get; set; }

    /// <summary>最近一次失败原因(排障用)。</summary>
    public string? LastError { get; set; }

    /// <summary>最近一次尝试时刻(运维查看"最近一次尝试"的口径)。</summary>
    public DateTime? LastAttemptAt { get; set; }

    /// <summary>
    /// 稳定幂等标识(事件 + 渠道 + 收件人的确定性派生):网关支持幂等时随请求下发,
    /// 让"结果未知"的任务重发时能被网关侧去重。
    /// </summary>
    public required string IdempotencyKey { get; set; }

    public DateTime CreateTime { get; set; }

    public DateTime UpdateTime { get; set; }
}
