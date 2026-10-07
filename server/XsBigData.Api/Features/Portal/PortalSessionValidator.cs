using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户会话回查(P1,对齐管理端 SessionValidator):
///   1. 绝对会话上限(门户 7 天滑动,30 天强制重登,不让活跃会话无限续期);
///   2. 5 分钟节流回查:账号被拒审/停用即时踢出;
///   3. 姓名/用户类型变更按库内最新值重建 claim,无需重新登录。
/// </summary>
public static class PortalSessionValidator
{
    private static readonly TimeSpan AbsoluteLifetime = TimeSpan.FromDays(30);

    private static readonly TimeSpan ValidationInterval = TimeSpan.FromMinutes(5);

    public static async Task ValidateAsync(CookieValidatePrincipalContext ctx)
    {
        var utcNow = DateTimeOffset.UtcNow;

        // 1) 绝对会话上限。判定基准是登录时刻(xs:orig claim)而非票据 IssuedUtc——滑动过期
        // 与回查重签都会把 IssuedUtc 刷成当前时刻,依赖它活跃会话可无限续期(2026-09-28
        // 攻击面审查 A2,与管理端 SessionValidator 同口径);存量票据无该 claim 回落 IssuedUtc 自然老化
        var origRaw = ctx.Principal?.FindFirstValue(AuthSession.OrigClaimType)
            ?? ctx.Properties.IssuedUtc?.ToString("O", CultureInfo.InvariantCulture);
        if (origRaw is { }
            && DateTimeOffset.TryParse(origRaw, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var orig)
            && utcNow - orig > AbsoluteLifetime)
        {
            ctx.RejectPrincipal();
            return;
        }

        // 2) 节流:票据属性按方案各存一份,与 AuthSession.LastValidatedKey 同键不冲突
        if (ctx.Properties.Items.TryGetValue(AuthSession.LastValidatedKey, out var raw)
            && DateTimeOffset.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var last)
            && utcNow - last < ValidationInterval)
        {
            return;
        }

        var principal = ctx.Principal;
        if (principal?.Identity?.IsAuthenticated != true
            || !int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            ctx.RejectPrincipal();
            return;
        }

        var db = ctx.HttpContext.RequestServices.GetRequiredService<XsBigDataDbContext>();
        var user = await db.PortalUsers.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId, ctx.HttpContext.RequestAborted);
        if (IsRevoked(user, principal))
        {
            // 拒审/停用或安全戳已轮换:立即失效
            ctx.RejectPrincipal();
            return;
        }

        // 3) 库内姓名/类型刷新进票据;换票同时续上回查节流。
        // xs:orig 原样透传(绝对上限的判定基准,回查重建不得刷新它)
        ctx.ReplacePrincipal(PortalAuthEndpoints.BuildPrincipal(
            user!, principal.FindFirstValue(AuthSession.OrigClaimType)));
        ctx.ShouldRenew = true;
        ctx.Properties.Items[AuthSession.LastValidatedKey] = DateTimeOffset.UtcNow.ToString("O", CultureInfo.InvariantCulture);
    }

    /// <summary>账号不可用或票据安全戳与库内不一致时吊销会话(审查修复 2026-10-07 S-5:
    /// 戳比对换常量时间形态,口径对齐管理端 SessionValidator)。</summary>
    internal static bool IsRevoked(PortalUser? user, ClaimsPrincipal principal) =>
        user is not { Status: PortalUserStatus.Approved }
        || !StampEquals(user.SecurityStamp, AuthSession.StampOf(principal));

    /// <summary>安全戳常量时间比较(审查修复 2026-10-07 S-5):两侧均为定长随机戳
    /// (Guid "N" 形态 32 字符,见 AuthSession.NewStamp)——先比长度(长度非机密),再走
    /// <see cref="CryptographicOperations.FixedTimeEquals"/> 消除理论时序旁路;null 语义与
    /// string.Equals 一致(双 null 为等)。</summary>
    private static bool StampEquals(string? stamp, string? claim)
    {
        if (stamp is null || claim is null)
            return stamp is null && claim is null;
        return stamp.Length == claim.Length
            && CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(stamp), Encoding.UTF8.GetBytes(claim));
    }
}
