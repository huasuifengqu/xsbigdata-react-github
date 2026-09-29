using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>Cookie Secure 策略。</summary>
public enum CookieSecureMode
{
    /// <summary>自动(默认):Development 下 None(本地 HTTP 调试需要),其余环境一律 Always。</summary>
    Auto = 0,

    /// <summary>始终带 Secure 标志。</summary>
    Always = 1,

    /// <summary>永不带 Secure 标志(仅限确定全链路可信的内网 HTTP 部署)。</summary>
    None = 2,
}

/// <summary>认证与传输安全选项(配置节 Authentication)。</summary>
public sealed class AuthOptions
{
    public const string SectionName = "Authentication";

    /// <summary>
    /// 会话回查间隔(分钟)。0 = 每个请求都回查(合法兜底口径)。
    /// 停用账号 / 改密 / 收回权限后,旧会话最多在间隔内失效。
    /// 审查 N-13:负数属配置错误,启动即失败(不再静默退化成"每请求回查")。
    /// </summary>
    [Range(0, int.MaxValue)]
    public int ValidationIntervalMinutes { get; set; } = 5;

    /// <summary>
    /// 绝对会话上限(小时)。Cookie 配了滑动过期,持续活跃的会话本可无限续期;
    /// 超过该上限强制重新登录。0 = 不设上限(合法);负数属配置错误,启动即失败(审查 N-13)。
    /// </summary>
    [Range(0, int.MaxValue)]
    public int AbsoluteSessionHours { get; set; } = 12;

    /// <summary>
    /// Cookie Secure 标志策略(安全审查原报告第 2 条)。
    /// 默认 Auto:Development 放行以便本地 HTTP 调试,其余环境强制 Secure。
    /// 一旦上 HTTPS 就必须保持 Always,否则 Cookie 会在 HTTP 下裸传或被降级。
    /// </summary>
    public CookieSecureMode CookieSecure { get; set; } = CookieSecureMode.Auto;

    /// <summary>
    /// 是否强制 HTTPS 跳转(原报告第 1 条)。null = 自动(非 Development 开启)。
    /// 若 TLS 由反向代理卸载且未正确转发 X-Forwarded-Proto,开启会导致重定向死循环——届时显式设为 false。
    /// </summary>
    public bool? RequireHttps { get; set; }

    /// <summary>
    /// 是否发送 HSTS 响应头(原报告第 1 条)。null = 自动(非 Development 开启)。
    /// HSTS 是面向浏览器的长期承诺,确认全站 HTTPS 稳定后再固定开启。
    /// </summary>
    public bool? UseHsts { get; set; }

    public CookieSecurePolicy ResolveSecurePolicy(bool isDevelopment) => CookieSecure switch
    {
        CookieSecureMode.Always => CookieSecurePolicy.Always,
        CookieSecureMode.None => CookieSecurePolicy.None,
        _ => isDevelopment ? CookieSecurePolicy.None : CookieSecurePolicy.Always,
    };

    public bool ShouldRequireHttps(bool isDevelopment) => RequireHttps ?? !isDevelopment;

    public bool ShouldUseHsts(bool isDevelopment) => UseHsts ?? !isDevelopment;

    /// <summary>登录失败锁定(原报告第 4 条)。子节 Authentication:Login。</summary>
    public LoginLockoutOptions Login { get; set; } = new();
}

/// <summary>
/// 安全戳(security stamp)工具:会话吊销的唯一手段。
///
/// 背景(安全审查补充报告 A2 / 原报告第 3 条):Cookie 认证是自治的,服务端无会话存储,
/// 登录时权限码全部烘焙进 claim,业务端点只验证 claim 不回查库。后果:
///   ① 停用账号(State=false)后其现有会话仍可继续操作;
///   ② 收回角色 / 收回菜单授权后,旧会话的权限不减;
///   ③ 重置密码后,持有旧密码者已登录的会话不受影响。
///
/// 对策:users.security_stamp 列 + 定期回查。任何影响"该账号能做什么"的变更都轮换安全戳,
/// 回查时发现戳不匹配即吊销会话;同时回查账号启用状态,并按库内最新授权重建 claim。
/// </summary>
public static class AuthSession
{
    /// <summary>安全戳 claim。与库内 users.security_stamp 比对。</summary>
    public const string StampClaimType = "xs:stamp";

    /// <summary>
    /// 当前基地 claim(按基地数据范围,见 DataScopeContext)。登录签默认值,切换端点重签;
    /// 缺失/null = 全域合并视图。SessionValidator 重建 claim 时按 IsCarriedOver 原样保留。
    /// </summary>
    public const string BaseClaimType = "xs:base";

    /// <summary>
    /// 会话起点 claim(绝对会话上限的判定基准)。Cookie 的滑动过期与回查重签都会把票据
    /// IssuedUtc 刷成当前时刻,依赖它判绝对上限等于让活跃会话无限续期(2026-09-28 攻击面
    /// 审查 A2);登录时刻固化成不可变 claim 后,回查重建(IsCarriedOver)与切换基地都原样
    /// 携带,只有重新登录/改密换票才会刷新。
    /// </summary>
    public const string OrigClaimType = "xs:orig";

    /// <summary>Cookie 属性键:上次回查时刻(节流用)。</summary>
    public const string LastValidatedKey = ".xs.validated";

    /// <summary>生成一个安全戳。</summary>
    public static string NewStamp() => Guid.NewGuid().ToString("N");

    /// <summary>以 Invariant roundtrip 形态格式化会话起点(登录/换票共用同一口径)。</summary>
    public static string NewOrigClaim() => DateTimeOffset.UtcNow.ToString("o", CultureInfo.InvariantCulture);

    /// <summary>轮换指定账号的安全戳(调用方负责 SaveChanges)。</summary>
    public static async Task RotateUserAsync(XsBigDataDbContext db, int userId, CancellationToken ct)
    {
        await db.Users
            .Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.SecurityStamp, NewStamp()), ct);
    }

    /// <summary>轮换某角色下全部成员的安全戳(角色授权/状态变更时调用)。</summary>
    public static async Task<int> RotateRoleMembersAsync(XsBigDataDbContext db, int roleId, CancellationToken ct)
    {
        var memberIds = await db.UserRoles.AsNoTracking()
            .Where(ur => ur.RoleId == roleId)
            .Select(ur => ur.UserId)
            .ToListAsync(ct);
        if (memberIds.Count == 0)
        {
            return 0;
        }

        return await db.Users
            .Where(u => memberIds.Contains(u.Id))
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.SecurityStamp, NewStamp()), ct);
    }

    /// <summary>把安全戳写进登录票据。</summary>
    public static void AddStampClaim(ClaimsIdentity identity, string stamp) =>
        identity.AddClaim(new Claim(StampClaimType, stamp));

    /// <summary>读取票据中的安全戳。</summary>
    public static string? StampOf(ClaimsPrincipal principal) =>
        principal.FindFirstValue(StampClaimType);
}
