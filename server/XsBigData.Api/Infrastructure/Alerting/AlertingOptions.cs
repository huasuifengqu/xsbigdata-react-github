namespace XsBigData.Api.Infrastructure.Alerting;

/// <summary>
/// 告警底座配置(节名 Alerting)。间隔/窗口语义:
/// 评估任务每 EvaluateIntervalMinutes 跑一轮;只评估 RecentWindowMinutes 内有读数的传感器;
/// 同设备同告警类型在 QuietPeriodMinutes 内只产生一条事件(周期性提醒语义)。
/// </summary>
public sealed class AlertingOptions
{
    public const string SectionName = "Alerting";

    /// <summary>阈值评估周期(分钟)。建议为采集频率的 1~2 倍。</summary>
    public int EvaluateIntervalMinutes { get; set; } = 5;

    /// <summary>取最新读数的回看窗口(分钟)。离线超窗不产生阈值告警(离线告警为 AlertType.Offline 预留)。</summary>
    public int RecentWindowMinutes { get; set; } = 60;

    /// <summary>静默期(分钟):持续超限时每个静默期提醒一次,恢复后再次超限重新告警。</summary>
    public int QuietPeriodMinutes { get; set; } = 60;

    /// <summary>短信渠道配置。</summary>
    public SmsGatewayOptions Sms { get; set; } = new();
}

/// <summary>
/// 通用 HTTP 短信网关配置:国内短信服务商普遍以「URL + 请求体模板 + 鉴权头」形式提供 HTTP API,
/// 三要素全部配置化,服务商确定后只配不发版。鉴权头/网关地址/接收号等敏感项走 user-secrets,不进 git。
/// </summary>
public sealed class SmsGatewayOptions
{
    /// <summary>总开关(false 时渠道降级:告警仍落库,通知状态记 Skipped)。</summary>
    public bool Enabled { get; set; }

    /// <summary>网关地址;Method=GET 时占位符可内嵌在 URL query 中。</summary>
    public string? GatewayUrl { get; set; }

    /// <summary>HTTP 方法(POST/GET/PUT)。</summary>
    public string Method { get; set; } = "POST";

    /// <summary>请求体类型:application/json 或 application/x-www-form-urlencoded(占位符值按此决定转义方式)。</summary>
    public string ContentType { get; set; } = "application/json";

    /// <summary>
    /// 请求体模板,支持占位符 {phone}/{content}(单大括号,按接收人逐次替换)。
    /// JSON 示例:{"mobile":"{phone}","content":"{content}"};
    /// form 示例:phone={phone}&amp;content={content}(值自动 UrlEncode)。
    /// </summary>
    public string? BodyTemplate { get; set; }

    /// <summary>请求头(鉴权用,如 Authorization / APPCODE);值走 user-secrets。</summary>
    public Dictionary<string, string> Headers { get; set; } = [];

    /// <summary>接收手机号列表(系统尚无联系人实体,本期由配置承载;后续接入用户体系后改为按角色解析)。</summary>
    public List<string> Recipients { get; set; } = [];

    /// <summary>单次请求超时(秒)。</summary>
    public int TimeoutSeconds { get; set; } = 10;

    /// <summary>可选:响应体包含此串才算成功(部分服务商 HTTP 200 但业务码报错)。</summary>
    public string? SuccessContains { get; set; }

    /// <summary>
    /// 幂等标识请求头名(审查修复 2026-12-10 P2-1):非空时每次发送随请求下发稳定的
    /// <c>idempotencyKey</c>,让"结果未知"的任务重发时能被网关侧去重。留空 = 网关不支持,不下发。
    /// </summary>
    public string? IdempotencyHeader { get; set; }
}

/// <summary>
/// 告警通知任务调度配置(审查修复 2026-12-10 P2-1,节名 Alerting:Notify)。
/// 重试上限与退避决定"可重试失败"最终收敛,租约决定发送方崩溃后任务多久可被回收。
/// </summary>
public sealed class AlertNotifyOptions
{
    /// <summary>最大尝试次数(含首次):达上限仍未成功即转永久失败,不再重发。</summary>
    public int MaxAttempts { get; set; } = 3;

    /// <summary>首次重试退避(秒);后续按倍数递增,上限 <see cref="MaxBackoffSeconds"/>。</summary>
    public int InitialBackoffSeconds { get; set; } = 60;

    /// <summary>退避倍数(指数退避)。</summary>
    public double BackoffMultiplier { get; set; } = 3;

    /// <summary>退避上限(秒)。</summary>
    public int MaxBackoffSeconds { get; set; } = 900;

    /// <summary>单条任务租约(秒):到期后仅幂等渠道可自动补发,其他渠道记为结果未知。</summary>
    public int LeaseSeconds { get; set; } = 120;

    /// <summary>单轮领取上限(避免一次扫太多;积压时分轮收敛)。</summary>
    public int BatchSize { get; set; } = 100;

    /// <summary>派发周期(秒):独立于评估周期的发送轮询。</summary>
    public int DispatchIntervalSeconds { get; set; } = 30;
}
