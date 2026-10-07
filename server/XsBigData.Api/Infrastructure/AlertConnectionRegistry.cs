using System.Collections.Concurrent;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 告警连接会话注册表(审查修复 2026-10-07 A-9:自 Features/Alerts/AlertConnectionGuard 下沉,
/// 静态可变状态与 TwoFactorService 的会话态同级收在 Infrastructure,不再开"静态状态在 Features"先例)。
/// 建连由 AlertHub 登记 (userId, 安全戳, 所入组),断开移除;AlertConnectionGuard 按与 Cookie
/// 回查相同的间隔对库重验,失效连接摘组并通知下线。纯搬移,键值语义一字未改。
/// </summary>
public static class AlertConnectionRegistry
{
    /// <summary>连接 id → 登记信息(建连写入 / 断开移除 / 守卫清理)。</summary>
    internal static readonly ConcurrentDictionary<string, AlertConnectionRegistration> Connections = new();
}

/// <summary>连接登记项:守卫判定所需的最小会话事实(刻度取单调时钟,不受对时影响)。</summary>
public sealed record AlertConnectionRegistration(int UserId, string SecurityStamp, string[] Groups, long ConnectedAtTickMs);
