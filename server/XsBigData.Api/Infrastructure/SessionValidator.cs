using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// Cookie 会话定期回查(安全审查补充报告 A2 / 原报告第 3 条)。
///
/// Cookie 认证是自治的:登录时权限码与安全戳一次性烘焙进票据,业务端点只验证 claim。
/// 此前除 <c>/api/auth/me</c> 外没有任何回查,于是
///   停用账号 → 旧会话照用;收回角色/菜单 → 旧会话权限不减;重置密码 → 已登录者不受影响。
///
/// 本处理器按 <see cref="AuthOptions.ValidationIntervalMinutes"/> 回查一次:
///   1. 超过绝对会话上限 → 拒绝(滑动过期不该让会话无限续期);
///   2. 账号不存在或已停用 → 拒绝;
///   3. 安全戳与库内不一致(改密/收权/改角色) → 拒绝;
///   4. 否则以库内最新授权重建 claim,顺带让权限变更无需重新登录即生效。
/// </summary>
public static class SessionValidator
{
    public static async Task ValidateAsync(CookieValidatePrincipalContext ctx)
    {
        var options = ctx.HttpContext.RequestServices.GetRequiredService<IOptions<AuthOptions>>().Value;
        var utcNow = DateTimeOffset.UtcNow;

        // 1) 绝对会话上限:持续活跃的会话不该靠滑动过期无限续期。
        // 判定基准是登录时刻(xs:orig claim)而非票据 IssuedUtc——滑动过期与回查重签都会把
        // IssuedUtc 刷成当前时刻,依赖它活跃会话可无限续期(2026-09-28 攻击面审查 A2)。
        // 部署前签发的存量票据无该 claim,回落 IssuedUtc 保持旧口径自然老化
        if (options.AbsoluteSessionHours > 0)
        {
            var origRaw = ctx.Principal?.FindFirstValue(AuthSession.OrigClaimType)
                ?? ctx.Properties.IssuedUtc?.ToString("o", CultureInfo.InvariantCulture);
            if (origRaw is { }
                && DateTimeOffset.TryParse(origRaw, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var orig)
                && utcNow - orig > TimeSpan.FromHours(options.AbsoluteSessionHours))
            {
                Reject(ctx);
                return;
            }
        }

        // 2) 节流:未到回查窗口直接放行(避免每请求一次库查询)
        var interval = TimeSpan.FromMinutes(options.ValidationIntervalMinutes);
        if (interval > TimeSpan.Zero
            && ctx.Properties.Items.TryGetValue(AuthSession.LastValidatedKey, out var raw)
            && DateTimeOffset.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var last)
            && utcNow - last < interval)
        {
            return;
        }

        var principal = ctx.Principal;
        if (principal?.Identity?.IsAuthenticated != true
            || !int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            Reject(ctx);
            return;
        }

        var db = ctx.HttpContext.RequestServices.GetRequiredService<XsBigDataDbContext>();
        // 审查 R-3(2026-09-09):回查补取消令牌,与三行后 OfUserAsync 的 RequestAborted 同一口径
        var user = await db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId, ctx.HttpContext.RequestAborted);

        // 3) 账号已删除 / 已停用 / 安全戳已轮换 → 吊销会话
        if (user is null
            || !user.State
            || !string.Equals(user.SecurityStamp, AuthSession.StampOf(principal), StringComparison.Ordinal))
        {
            Reject(ctx);
            return;
        }

        // 4) 以库内最新授权重建 claim(权限被收回即刻生效,被新增也无需重新登录)
        var permissions = await PrincipalPermissions.OfUserAsync(db, user.Id, user.Username, ctx.HttpContext.RequestAborted);
        var identity = new ClaimsIdentity(
            principal.Identity.AuthenticationType, ClaimTypes.Name, ClaimTypes.Role);

        // 保留安全戳与回查时刻之外的原有声明,避免丢掉框架注入的声明
        foreach (var claim in principal.Claims.Where(IsCarriedOver))
        {
            identity.AddClaim(claim);
        }

        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, user.Id.ToString(CultureInfo.InvariantCulture)));
        identity.AddClaim(new Claim(ClaimTypes.Name, user.DisplayName));
        identity.AddClaim(new Claim(AppPermissions.UsernameClaimType, user.Username));
        AuthSession.AddStampClaim(identity, user.SecurityStamp);
        foreach (var code in permissions)
        {
            identity.AddClaim(new Claim(AppPermissions.ClaimType, code));
        }

        ctx.ReplacePrincipal(new ClaimsPrincipal(identity));
        ctx.Properties.Items[AuthSession.LastValidatedKey] = utcNow.ToString("o", CultureInfo.InvariantCulture);
        ctx.ShouldRenew = true;
    }

    /// <summary>
    /// 拒绝会话并删除无效 Cookie(安全审查 L-2,2026-09-10):此前只 RejectPrincipal 不清 Cookie,
    /// 被拒浏览器每请求重复落一次 DB 回查,直到 Cookie 自然过期;删除后立即回到匿名态,
    /// 与"停用即踢"语义闭环。
    /// </summary>
    private static void Reject(CookieValidatePrincipalContext ctx)
    {
        ctx.RejectPrincipal();
        ctx.Response.Cookies.Delete(ctx.Options.Cookie.Name!); // 名称在注册处显式配置,不会为 null
    }

    /// <summary>重建票据时保留的声明:排除本次会重新计算的身份/权限/安全戳三类。</summary>
    private static bool IsCarriedOver(Claim claim) =>
        claim.Type is not (ClaimTypes.NameIdentifier
            or ClaimTypes.Name
            or AppPermissions.UsernameClaimType
            or AuthSession.StampClaimType)
        && claim.Type != AppPermissions.ClaimType;
}
