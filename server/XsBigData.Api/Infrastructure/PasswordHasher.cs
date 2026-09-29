namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 密码哈希统一入口(安全审查补充报告 C3)。
///
/// 此前三处直接调 <c>BCrypt.Net.BCrypt.HashPassword(pwd)</c>,依赖库默认工作因子且无法集中调整。
/// 显式指定后:
///   - 调整只需改这一处;
///   - 登录端的恒定时间兜底哈希(<c>AuthEndpoints.DummyHash</c>)可与真实哈希用同一因子,
///     保证「用户不存在」与「密码错误」耗时一致,时间侧信道不因升级因子而重新出现。
///
/// 既有哈希仍可正常校验——BCrypt 的因子编码在哈希串里,Verify 按串内因子执行,与常量无关。
/// </summary>
public static class PasswordHasher
{
    /// <summary>BCrypt 工作因子。12 ≈ 单次 250ms 量级,内网系统可接受;硬件升级后可上调。</summary>
    public const int WorkFactor = 12;

    public static string Hash(string password) => BCrypt.Net.BCrypt.HashPassword(password, WorkFactor);
}
