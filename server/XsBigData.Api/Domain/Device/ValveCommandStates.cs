namespace XsBigData.Api.Domain.Device;

/// <summary>
/// 阀门命令派发状态(S4-01)。数据库生成列 control_logs.dispatch_state 的唯一取值口径,
/// 由既有兼容列(dispatched_at / executed_at / dispatching_at / dispatch_hold_reason /
/// superseded_at)派生,避免新旧写入方各写一份状态导致漂移。
/// 活动集合 <see cref="ActiveStates"/> 同时是唯一活动命令约束的过滤条件:
/// 每台设备在任一时刻最多一条活动命令,其余状态视为已了结。
/// </summary>
public static class ValveCommandStates
{
    /// <summary>待派发:已受理,尚未写老库。</summary>
    public const string Pending = "pending";

    /// <summary>派发中:发送资格已被某个 Relay 实例消费,结果尚未落定。</summary>
    public const string Dispatching = "dispatching";

    /// <summary>已派发:老库已存在对应日志,等待采集机回执。</summary>
    public const string Dispatched = "dispatched";

    /// <summary>待核对:老库是否接单无法自证(断连/日志歧义/超时),设备挂起等待人工裁定。</summary>
    public const string Unverified = "unverified";

    /// <summary>已完结:已回读执行结果(成功或失败均由 execute_result 表达)。</summary>
    public const string Closed = "closed";

    /// <summary>已作废:升级期同设备多条在途命令的冲突处置,保留最新一条,其余置此状态。</summary>
    public const string Superseded = "superseded";

    /// <summary>设备当前没有活动命令(仅用于阀门查询行,不落库)。</summary>
    public const string Idle = "idle";

    /// <summary>活动状态集合(占用设备单活动命令槽)。</summary>
    public static readonly string[] ActiveStates = [Pending, Dispatching, Dispatched, Unverified];

    /// <summary>状态的中文短标签(审计与页面展示)。</summary>
    public static string Label(string state) => state switch
    {
        Pending => "待派发",
        Dispatching => "派发中",
        Dispatched => "已派发",
        Unverified => "待核对",
        Closed => "已完结",
        Superseded => "已作废",
        Idle => "空闲",
        _ => state,
    };
}
