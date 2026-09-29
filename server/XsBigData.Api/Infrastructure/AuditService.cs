using XsBigData.Api.Domain.Audit;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 审计写入口(查询走 Audit 切片)。事件类型口径对齐老系统:系统登录/用户管理/角色管理/权限管理。
/// 来源 IP 经 <see cref="IHttpContextAccessor"/> 自动捕获(补充报告 B5)——
/// 前提是反向代理转发了 <c>X-Forwarded-For</c> 且 <c>UseForwardedHeaders</c> 已启用(见 Program.cs)。
/// </summary>
public sealed class AuditService(XsBigDataDbContext db, IHttpContextAccessor? httpAccessor)
{
    /// <summary>operator_name 入库上限:攻击者可控的登录用户名等入参,防其撑大 audit_logs.operator_name(text)。</summary>
    private const int MaxOperatorNameLength = 128;

    /// <summary>追加一条审计并立即落库。</summary>
    public async Task LogAsync(int operatorId, string operatorName, string eventType, string content, CancellationToken ct = default)
    {
        // 安全审查 M2:攻击者可用海量超长用户名触发登录失败审计,operator_name 为无长度限制的 text,
        // 入库前统一截断,既防审计表被撑大,也避免审计内容被垃圾串污染
        operatorName = Truncate(operatorName, MaxOperatorNameLength);

        db.AuditLogs.Add(new AuditLog
        {
            OperatorId = operatorId,
            OperatorName = operatorName,
            EventType = eventType,
            Content = content,
            ClientIp = httpAccessor?.HttpContext?.Connection.RemoteIpAddress?.ToString(),
            CreateTime = Infrastructure.BeijingClock.Now,
        });
        await db.SaveChangesAsync(ct);
    }

    /// <summary>追加一条审计但不落库:与业务写入共用下一次 SaveChanges(EF 单次 SaveChanges 本身即单事务),
    /// 实现"业务+审计"原子提交。台账/档案等业务写端点用此口径;ExecuteUpdate 即时执行类仍走 LogAsync+显式事务。</summary>
    public void Enqueue(int operatorId, string operatorName, string eventType, string content)
    {
        // 截断口径与 LogAsync 一致
        db.AuditLogs.Add(new AuditLog
        {
            OperatorId = operatorId,
            OperatorName = Truncate(operatorName, MaxOperatorNameLength),
            EventType = eventType,
            Content = content,
            ClientIp = httpAccessor?.HttpContext?.Connection.RemoteIpAddress?.ToString(),
            CreateTime = Infrastructure.BeijingClock.Now,
        });
    }

    /// <summary>截断到上限字符数(超出即截,防御性兜底)。</summary>
    private static string Truncate(string? value, int max) =>
        string.IsNullOrEmpty(value) ? string.Empty
            : value.Length <= max ? value : value[..max];
}
