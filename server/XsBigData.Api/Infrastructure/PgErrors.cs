using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// PostgreSQL 数据库错误码 → 业务语义的判定(审查 L-6):把 DbUpdateException 的 InnerException
/// 按 SqlState 分类,替代此前"Message.Contains(23505)"的字符串匹配与一刀切文案。
/// </summary>
public static class PgErrors
{
    /// <summary>唯一约束冲突(23505):业务幂等键(如同传感器同时间的读数)已存在。</summary>
    public static bool IsUniqueViolation(DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

    /// <summary>检查违反(23514):分区表路由失败("no partition of relation ... found for row")以此码抛出。</summary>
    public static bool IsCheckViolation(DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.CheckViolation };
}
