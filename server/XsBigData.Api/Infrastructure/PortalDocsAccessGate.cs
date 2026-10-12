using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Features.Portal;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 门户文档附件访问门(审查 XS-SEC-02,2026-09-11):申报/验收材料(/portal-files/docs/**)不再
/// 由静态中间件匿名伺服——GUID 能力 URL 一旦经转发/日志/Referer 泄漏,任何匿名者都能下载敏感材料。
/// 本门在静态中间件之前拦截 docs 路径,放行条件(二选一):
///   1. 持有效门户会话(XS.Portal.Auth 票据经安全戳回查)且为该文件归属人——FIX-06(2026-09-28)
///      落地:上传时登记归属表 portal_doc_files,逐文件校验"本人才可见";
///   2. 持有效管理端会话且具申报审核或验收录入权限(会话回查保证权限实时生效)。
/// 归属表无档的文件(启用前上传的历史文件)按非本人处理:宁可本人重传,不给横向越权留口子。
/// </summary>
public static class PortalDocsAccessGate
{
    /// <summary>可查看申报/验收材料的管理端权限码(对齐 PortalAdminProjectEndpoints 的审核入口)。</summary>
    private static readonly HashSet<string> ReviewPermissions =
        [AppPermissions.PortalApplyAudit, AppPermissions.PortalAcceptanceManage];

    public static IApplicationBuilder UsePortalDocsAccessGate(this IApplicationBuilder app) => app.Use(async (ctx, next) =>
    {
        if (ctx.Request.Path.StartsWithSegments("/portal-files/docs")
            && !await IsAuthorizedAsync(ctx))
        {
            // 与受保护 API 同形:JSON 401 + 统一信封(2026-10-13 裸匿名对象收敛),而非静态中间件的 404/空体
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            await ctx.Response.WriteAsJsonAsync(ApiResult.Fail("未授权访问"));
            return;
        }

        await next();
    });

    private static async Task<bool> IsAuthorizedAsync(HttpContext ctx)
    {
        // 门户会话:票据校验含安全戳回查(AddCookie OnValidatePrincipal),失效票据拿不到主体
        var portal = await ctx.AuthenticateAsync(PortalAuth.SchemeName);
        if (portal.Succeeded)
        {
            // FIX-06:逐文件归属校验,闭合"任意门户会话凭 URL 互访他人材料"的横向越权
            if (!int.TryParse(portal.Principal!.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)
                || userId <= 0)
            {
                return false;
            }

            var db = ctx.RequestServices.GetRequiredService<XsBigDataDbContext>();
            return await db.PortalDocFiles
                .AnyAsync(f => f.Url == ctx.Request.Path.Value && f.OwnerUserId == userId);
        }

        // 管理端会话:默认方案 + 审核类权限(权限 claim 由登录/回查按库内最新重建)
        var mgmt = await ctx.AuthenticateAsync();
        return mgmt.Succeeded
            && mgmt.Principal!.FindAll(AppPermissions.ClaimType)
                .Any(c => ReviewPermissions.Contains(c.Value));
    }
}
