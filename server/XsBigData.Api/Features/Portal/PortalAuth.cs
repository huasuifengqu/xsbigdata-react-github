namespace XsBigData.Api.Features.Portal;

/// <summary>门户认证方案常量。P1:双 scheme 同进程共存(方案 §4.2);登录/注册/会话回查已接入本方案。</summary>
public static class PortalAuth
{
    /// <summary>第二 Cookie 方案名(默认方案 XS.Auth 见 Program.cs;两套账号体系彻底分家)。</summary>
    public const string SchemeName = "XS.Portal";

    /// <summary>门户用户类型 claim(票据与回查重建共用)。</summary>
    public const string LevelClaimType = "portal_level";

    /// <summary>
    /// 门户登录用户授权策略(2026-09-09 起门户公开读接口统一挂本策略):
    /// 前端已整体登录后可见,后端同步收紧防绕过前端直调 API;登录/注册/验证码/state 保持匿名。
    /// </summary>
    public const string UserPolicy = "portal-user";
}
