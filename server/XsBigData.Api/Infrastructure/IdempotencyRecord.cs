namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 幂等键去重表:客户端对「创建类」POST 附带 Idempotency-Key(提交意图的 UUID,重试/重提交复用),
/// 服务端按(用户, 路由, 键)唯一仲裁——并发双发只有一个真正执行,另一个回放首次的响应快照。
/// 弱网下「请求发出去了、响应没回来」的用户重进重提,是客户端在途锁防不住的重复创建;
/// 该表把这道防线从客户端尽力升级为端到端保证(R6)。
/// 响应快照只存(状态码, JSON 体),另存一份请求体指纹供"同键换体"的判据;TTL 过期后同键重新执行
/// (键的生命周期=提交会话,不是永久约束)。
/// UserId 是认证 claim 里的裸 id:管理端 users 与门户 portal_users 是两套账号系统,
/// 路由键的前缀(/api/... 与 /api/portal|portal-admin/...)天然区分两套体系,因此不设 FK 导航、
/// 不混连两表。表数据可重建(TTL 短、丢失的后果只是极旧的重复提交可能重复执行),不进备份。
/// </summary>
public class IdempotencyRecord
{
    public long Id { get; set; }

    /// <summary>提交人(键的作用域之一:不同用户的同值键互不干扰;两套账号体系靠路由键区分)</summary>
    public int UserId { get; set; }

    /// <summary>路由标识(方法+路径,如 "POST /api/sensors"——同用户同键打到不同端点视为不同意图)</summary>
    public required string Route { get; set; }

    /// <summary>客户端幂等键(UUID 形态,长度护栏见 IdempotencyKeyGate)</summary>
    public required string Key { get; set; }

    /// <summary>首次执行的响应状态码(回放用;0 = 占位未完成)</summary>
    public int StatusCode { get; set; }

    /// <summary>首次执行的响应体快照(JSON,回放用)</summary>
    public required string ResponseBody { get; set; }

    /// <summary>首次执行的请求体指纹(SHA-256 十六进制小写)。用于拒绝"同键换体"的回放:
    /// 键的语义是「一次提交意图」,同一枚键承载另一份请求体属于客户端用错键,
    /// 回放就是把用户没提交过的那份响应塞给他。仅 JSON 体认领,multipart 等形态存 null
    /// (认领的代价与判据口径见 IdempotencyKeyGate)</summary>
    public string? BodyFingerprint { get; set; }

    /// <summary>记录时刻(北京墙钟,TTL 起算点;A-16 业务时间戳统一口径)</summary>
    public DateTime CreatedAt { get; set; } = BeijingClock.Now;

    /// <summary>过期时刻(超过后记录可被清理,同键重新执行)</summary>
    public DateTime ExpiresAt { get; set; }
}
