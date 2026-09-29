namespace XsBigData.Api.Domain.Audit;

/// <summary>
/// 审计日志,口径平移老系统 ys_log_tbl(事件类型/操作人/内容),去租户化后无公司字段。
/// </summary>
public class AuditLog
{
    public long Id { get; set; }

    public int OperatorId { get; set; }

    public required string OperatorName { get; set; }

    /// <summary>事件类型,如"系统登录"、"用户管理"。</summary>
    public required string EventType { get; set; }

    /// <summary>操作内容,如"编辑了用户 张三"。</summary>
    public required string Content { get; set; }

    /// <summary>来源客户端 IP(IPv4/IPv6 文本;后台任务等无请求上下文时为空)。</summary>
    public string? ClientIp { get; set; }

    public DateTime CreateTime { get; set; }
}
