using System.ComponentModel.DataAnnotations;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Features.Auth;

/// <summary>
/// 两步验证自助管理端点(登录态;审查 2026-10-07 A-6 自 AuthEndpoints 拆出,路由字符串与
/// 行为原样搬移):绑定向导两步 + 状态感知 + 验密关闭。TOTP 自助管理与认证主流程
/// (login/logout/me)变更节奏不同,分文件维护。
/// setup 对已启用账号拒绝(重绑 = 无凭据换因子,与关闭等价,不得绕开密码闸);
/// confirm 增验当前登录密码(审查修复 2026-10-07 M-1:绑定在确认步才生效,与 disable 同款闸);
/// disable 密码错/未启用统一文案,不构成「该账号是否开着 2FA」的状态探针。
/// 审查修复 2026-10-07 S-1:四枚端点均挂 auth-account-write 档(10 次/分/用户,注册见 Program.cs)。
/// </summary>
public static class TwoFactorAccountEndpoints
{
    public static IEndpointRouteBuilder MapTwoFactorAccountEndpoints(this IEndpointRouteBuilder app)
    {
        // 与 AuthEndpoints 同前缀分组:最终路由(/api/auth/account/2fa/*)与拆分前一字不差
        var group = app.MapGroup("/api/auth").WithTags("认证");

        group.MapPost("/account/2fa/setup", TwoFactorSetupAsync).RequireAuthorization()
            .RequireRateLimiting(AdminRateLimiter.AccountWritePolicyName)
            .ProducesEnvelope<TwoFactorSetup>();
        group.MapPost("/account/2fa/confirm", TwoFactorConfirmAsync).RequireAuthorization()
            .RequireRateLimiting(AdminRateLimiter.AccountWritePolicyName)
            .ProducesEnvelope<TwoFactorConfirmResult>();
        group.MapGet("/account/2fa/status", TwoFactorStatusAsync).RequireAuthorization()
            .RequireRateLimiting(AdminRateLimiter.AccountWritePolicyName)
            .ProducesEnvelope<TwoFactorStatusResult>();
        group.MapPost("/account/2fa/disable", TwoFactorDisableAsync).RequireAuthorization()
            .RequireRateLimiting(AdminRateLimiter.AccountWritePolicyName)
            .ProducesEnvelope();

        return app;
    }

    /// <summary>绑定向导第一步:铸一次性绑定会话(5 分钟),返回 otpauth URI 与手工录入串。
    /// 已启用即拒(重绑与关闭等价,正路 = 先验密码关闭再重绑)。</summary>
    private static async Task<IResult> TwoFactorSetupAsync(
        HttpContext http, TwoFactorService twoFactor, CancellationToken ct)
    {
        var id = http.User.CurrentUserId; // 审查 2026-10-07 A-8:统一扩展替代本地复制
        if (id <= 0)
        {
            return Results.Unauthorized();
        }

        var (ok, error, setup) = await twoFactor.BeginSetupAsync(id, ct);
        return ok
            ? Results.Ok(ApiResponse<TwoFactorSetup>.Ok(setup!))
            : Results.Ok(ApiResponse<TwoFactorSetup>.Fail(error));
    }

    /// <summary>绑定向导第二步:验当前登录密码(审查修复 2026-10-07 M-1:确认即绑定生效,
    /// 复验密码防被劫会话无凭据换因子)与当前窗口码,通过即 seed 加密落库 + 一次性下发
    /// 10 组明文恢复码(刷新不可再看)。绑定会话已死走信封 Code=TwoFactorSetupSessionInvalid,
    /// 前端原位重铸会话;密码错按"登录密码不正确"拒绝,不计入动态码失败预算(两把闸各记各账)。</summary>
    private static async Task<IResult> TwoFactorConfirmAsync(
        TwoFactorConfirmRequest req, HttpContext http, TwoFactorService twoFactor, CancellationToken ct)
    {
        var id = http.User.CurrentUserId;
        if (id <= 0)
        {
            return Results.Unauthorized();
        }

        var (ok, error, errorCode, codes) =
            await twoFactor.ConfirmSetupAsync(id, req.SetupTicket, req.Code, req.Password, ct);
        return ok
            ? Results.Ok(ApiResponse<TwoFactorConfirmResult>.Ok(new TwoFactorConfirmResult(codes!)))
            : Results.Ok(ApiResponse<TwoFactorConfirmResult>.Fail(error, errorCode));
    }

    /// <summary>两步验证启用状态感知(seed 在列即已启用,前端登录前/向导入口消费)。</summary>
    private static async Task<IResult> TwoFactorStatusAsync(
        HttpContext http, TwoFactorService twoFactor, CancellationToken ct)
    {
        var id = http.User.CurrentUserId;
        if (id <= 0)
        {
            return Results.Unauthorized();
        }

        return Results.Ok(ApiResponse<TwoFactorStatusResult>.Ok(
            new TwoFactorStatusResult(await twoFactor.IsEnabledAsync(id, ct))));
    }

    /// <summary>自助关闭:验当前登录密码(防会话被劫后一键拆除第二因子)。无 data 回执;
    /// 密码错/未启用统一文案(见 TwoFactorService.DisableAsync),不构成状态探针。</summary>
    private static async Task<IResult> TwoFactorDisableAsync(
        TwoFactorDisableRequest req, HttpContext http, TwoFactorService twoFactor, CancellationToken ct)
    {
        var id = http.User.CurrentUserId;
        if (id <= 0)
        {
            return Results.Unauthorized();
        }

        var (ok, error) = await twoFactor.DisableAsync(id, req.Password, ct);
        return ok
            ? Results.Ok(ApiResult.Ok("两步验证已关闭"))
            : Results.Ok(ApiResult.Fail(error));
    }

    /// <summary>绑定向导第二步请求:绑定会话票据 + 认证器当前显示的 6 位动态码 + 当前登录密码
    /// (审查修复 2026-10-07 M-1:确认即绑定生效,复验密码防被劫会话无凭据换因子)。</summary>
    public sealed record TwoFactorConfirmRequest(
        [Required, MaxLength(128)] string SetupTicket = null!,
        [Required, MaxLength(64)] string Code = null!,
        [Required, MaxLength(128)] string Password = null!);

    /// <summary>绑定向导第二步回执:10 组明文恢复码,仅本次响应可见(刷新不可再看)。</summary>
    public sealed record TwoFactorConfirmResult(IReadOnlyList<string> RecoveryCodes);

    /// <summary>两步验证启用状态回执。</summary>
    public sealed record TwoFactorStatusResult(bool Enabled);

    /// <summary>自助关闭请求:当前登录密码(防会话被劫后一键拆除第二因子)。</summary>
    public sealed record TwoFactorDisableRequest([Required, MaxLength(128)] string Password = null!);
}
