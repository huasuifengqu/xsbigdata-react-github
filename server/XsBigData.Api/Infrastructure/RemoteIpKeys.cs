using System.Net;
using System.Net.Sockets;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 限流/失败锁定分区键的来源 IP 归一化:IPv6 一律取前 8 字节(/64)格式化为分区键,IPv4 原样。
/// 背景:IPv6 终端按 RFC 4941 随机化接口标识是常态,攻击者更能零成本伪造 /64 内海量后缀地址——
/// 逐地址建键会让固定窗口限流与失败锁定各存一份计数,桶数被撑爆、单源阈值形同虚设;
/// /64 是路由聚合的标准粒度,同站点用户天然同桶。IPv4 无此问题,保持逐 IP 粒度。
/// 消费方:PortalRateLimiter(IP 限流分区)、LoginAttemptGuard(IP 维度失败锁定键)、setup 收紧档。
/// </summary>
public static class RemoteIpKeys
{
    /// <summary>IPv6 归一化到 /64 前缀(键形如 2001:db8:1234:5678::/64);IPv4 原样;null 回 "unknown" 兜底键。</summary>
    public static string PartitionKey(IPAddress? ip)
    {
        if (ip is null)
        {
            return "unknown";
        }

        // 双栈监听下 IPv4 客户端常呈 ::ffff:a.b.c.d(AddressFamily 仍是 v6)——不还原的话
        // 全部 IPv4 用户会落进同一个 ::ffff:0:0/64 桶,限流退化为全站一桶
        if (ip.IsIPv4MappedToIPv6)
        {
            ip = ip.MapToIPv4();
        }

        if (ip.AddressFamily == AddressFamily.InterNetworkV6)
        {
            var bytes = ip.GetAddressBytes(); // IPv6 恒为 16 字节,前 8 字节即 /64 前缀
            return $"{new IPAddress(bytes.AsSpan(0, 8))}/64";
        }

        return ip.ToString();
    }

    /// <summary>字符串入口(失败锁定的 IP 维度键,调用方持有的是 ToString 后的 IP):null 原样返回;解析失败的原文原样返回(保持既有键口径)。</summary>
    public static string? PartitionKey(string? ip) =>
        ip is null ? null
            : IPAddress.TryParse(ip, out var parsed) ? PartitionKey(parsed)
            : ip;
}
