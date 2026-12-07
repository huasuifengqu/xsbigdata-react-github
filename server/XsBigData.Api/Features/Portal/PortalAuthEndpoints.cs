using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Features.Settings;
using XsBigData.Api.Infrastructure;using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户认证端点(P1 后半):验证码 / 会话状态(兼门户 Origin 的防伪令牌签发)/ 注册 / 登录 / 登出 / 我的资料。
/// 安全口径全部对齐管理端 AuthEndpoints:恒定时间登录、PG 共享限流表、CSRF 双 token;
/// 差异是走 XS.Portal 方案签发票据,账号体系与管理端彻底分家(方案 §4.2)。
/// </summary>
public static class PortalAuthEndpoints
{
    /// <summary>恒定时间兜底哈希(对齐 AuthEndpoints.DummyHash,消除用户名可枚举的时间差)。</summary>
    private static readonly string DummyHash = PasswordHasher.Hash("xsbigdata-portal-timing-equalizer");

    /// <summary>门户登录态授权(/my/* 与 auth 面共用;显式指定方案,默认方案是管理端 XS.Auth)。</summary>
    private static readonly AuthorizeAttribute PortalUserAuthorize = new() { AuthenticationSchemes = PortalAuth.SchemeName };

    public static IEndpointRouteBuilder MapPortalAuthEndpoints(this IEndpointRouteBuilder app)
    {
        // 审查 XS-SEC-01:AllowAnonymous 与 RequireAuthorization 同挂时前者胜出(AuthorizationMiddleware
        // 见到 IAllowAnonymous 即整体放行),故匿名端点与登录端点必须分到两个组,不能靠组级 AllowAnonymous 打底
        var anon = app.MapGroup("/api/portal/auth")
            .AllowAnonymous()
            .RequireRateLimiting(PortalRateLimiter.AuthPolicyName);
        // ALTCHA 挑战签发(2026-10-04 替代图形验证码):裸 JSON(信封外),altcha-widget
        // 直连解析(信封包装会让 widget 解析失败);签发无服务端状态,不再有容量饱和 429。
        // ExcludeFromDescription:挑战载荷供 widget 直连,不属于前端契约面
        anon.MapGet("/captcha", CaptchaAsync).ExcludeFromDescription();
        // 密码策略文案(密码方案批次 3):匿名——注册页在登录前就要拉文案展示;与登录/注册
        // 同桶(组级 portal-auth 档);文案与管理端同源(共用 PasswordPolicyDescription schema)
        anon.MapGet("/password-policy", PasswordPolicyAsync)
            .ProducesEnvelope<PasswordPolicyDescription>();
        anon.MapGet("/state", StateAsync)
            .ProducesEnvelope<PortalStateResponse>();
        anon.MapPost("/register", RegisterAsync)
            .ProducesEnvelope();
        anon.MapPost("/login", LoginAsync)
            .ProducesEnvelope<PortalSessionUser>();
        anon.MapPost("/logout", LogoutAsync)
            .ProducesEnvelope();

        var authed = app.MapGroup("/api/portal/auth")
            .RequireRateLimiting(PortalRateLimiter.WritePolicyName);
        authed.MapGet("/me", MeAsync).RequireAuthorization(PortalUserAuthorize)
            .ProducesEnvelope<PortalProfile>();
        authed.MapPut("/me", UpdateMeAsync).RequireAuthorization(PortalUserAuthorize)
            .ProducesEnvelope<PortalProfile>();
        authed.MapPost("/password", ChangePasswordAsync).RequireAuthorization(PortalUserAuthorize)
            .ProducesEnvelope();
        return app;
    }

    /// <summary>门户会话用户(登录/会话状态共用)。</summary>
    public sealed record PortalSessionUser(int Id, string LoginName, string? CustomerName, PortalUserLevel Level)
    {
        public static PortalSessionUser From(PortalUser user) =>
            new(user.Id, user.LoginName, user.CustomerName, user.Level);
    }

    /// <summary>门户会话状态(GET /state;前端启动时调用一次,完成 CSRF 令牌 + 会话引导)。UnreadMessages = 未读回复数(顶栏角标)。</summary>
    public sealed record PortalStateResponse(bool Authenticated, PortalSessionUser? User, int UnreadMessages = 0);

    /// <summary>我的资料(GET /me;P3「我的信息」编辑页的数据源)。</summary>
    public sealed record PortalProfile(
        int Id,
        string LoginName,
        string? CustomerName,
        int IdCardType,
        string IdCardNo,
        string MobilePhone,
        string? Email,
        PortalUserLevel Level,
        string? CompanyName,
        string? CompanyTaxNo,
        string? Bio,
        PortalUserStatus Status);

    public sealed record PortalLoginRequest(
        [property: Required, MaxLength(64)] string LoginName = null!,
        [property: Required, MaxLength(128)] string Password = null!,
        [property: Required, MaxLength(4096)] string Altcha = null!);

    /// <summary>
    /// 资料修改(登录名/证件/手机号/用户类型锁定不可改——老门户亦如此,改类型影响审核语义)。
    /// </summary>
    public sealed record PortalProfileUpdateRequest(
        [property: MaxLength(50)] string? CustomerName,
        [property: MaxLength(100), EmailAddress] string? Email,
        [property: MaxLength(100)] string? CompanyName,
        [property: MaxLength(50)] string? CompanyTaxNo,
        [property: MaxLength(1024)] string? Bio);

    public sealed record PortalChangePasswordRequest(
        [property: Required, MaxLength(128)] string OldPassword = null!,
        [property: Required, MaxLength(128)] string NewPassword = null!);

    /// <summary>ALTCHA 挑战签发:裸 JSON(信封外),altcha-widget 直连解析,前端契约不采集本端点。</summary>
    private static IResult CaptchaAsync(AltchaGuard altcha) =>
        Results.Json(altcha.Issue(), AltchaGuard.WireSerializerOptions);

    /// <summary>策略文案下发(门户,密码方案批次 3):与管理端同源共用
    /// <see cref="PasswordPolicyDescription"/>——契约单 schema 单守卫。</summary>
    private static IResult PasswordPolicyAsync() =>
        Results.Ok(ApiResponse<PasswordPolicyDescription>.Ok(new(PasswordPolicy.Describe())));

    private static async Task<IResult> StateAsync(HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        // 门户 Origin 的防伪令牌签发:管理端由"页面 GET 签发 XSRF"覆盖(Program.cs),门户是独立 origin,
        // 由本端点在门户应用启动时调用一次补齐令牌对(XSRF-TOKEN cookie + XSRF-REQUEST cookie),
        // 门户 http 层从 XSRF-REQUEST 读令牌随写请求回传——口径与管理端完全一致。
        var auth = await http.AuthenticateAsync(PortalAuth.SchemeName);
        // 门户写端点在授权阶段使用门户主体，签发也绑定同一个身份。
        http.User = auth.Principal ?? new ClaimsPrincipal(new ClaimsIdentity());
        var tokens = http.RequestServices.GetRequiredService<IAntiforgery>().GetAndStoreTokens(http);
        if (!string.IsNullOrEmpty(tokens.RequestToken))
        {
            http.Response.Cookies.Append("XSRF-REQUEST", tokens.RequestToken, new CookieOptions
            {
                HttpOnly = false, // 需前端 JS 读取后随请求头回传
                SameSite = SameSiteMode.Strict,
                Secure = !http.RequestServices.GetRequiredService<IWebHostEnvironment>().IsDevelopment(), // 审查 XS-SEC-05
                IsEssential = true,
            });
        }

        // 会话身份显式按门户方案认证:默认方案是管理端 XS.Auth,不能代表门户会话
        var user = int.TryParse(auth.Principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var uid)
            ? await db.PortalUsers.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uid, ct)
            : null;
        if (user is not { Status: PortalUserStatus.Approved })
        {
            return Results.Ok(ApiResponse<PortalStateResponse>.Ok(new PortalStateResponse(false, null)));
        }

        // 未读回复数(客服/专家的行,ReadByUser=false):门户顶栏角标
        var unread = await db.PortalMessages.AsNoTracking()
            .CountAsync(m => m.UserId == user.Id && m.Sender != PortalMessageSender.User && !m.ReadByUser, ct);
        return Results.Ok(ApiResponse<PortalStateResponse>.Ok(
            new PortalStateResponse(true, PortalSessionUser.From(user), unread)));
    }

    private static async Task<IResult> RegisterAsync(
        PortalRegisterRequest req,
        HttpContext http,
        XsBigDataDbContext db,
        AuditService audit,
        AltchaGuard altcha,
        CancellationToken ct)
    {
        // 豁免 CSRF 中间件的前提是"跨站表单发不出 application/json"(对齐 AuthEndpoints L-3),显式钉死
        if (http.Request.ContentType?.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) != true)
        {
            return Results.Json(ApiResponse<ApiResult>.Fail("不支持的请求内容类型"), statusCode: 415);
        }

        if (!await altcha.VerifyAsync(req.Altcha, db, ct))
        {
            // 文案分档:未附 payload = 还没做人机验证;附了但未过 = 提示重试(与管理端登录同口径)
            return Results.Ok(ApiResult.Fail(AltchaGuard.DescribeFailure(req.Altcha)));
        }

        // 密码策略校验在 ALTCHA 之后:违禁词由本处实时读库传入(每次设密生效)
        var loginName = req.LoginName.Trim();
        if (PortalRegistration.Check(req, loginName,
                await PasswordPolicySetting.LoadCustomTokensAsync(db, ct)) is { } businessError)
        {
            return Results.Ok(ApiResult.Fail(businessError));
        }

        if (await db.PortalUsers.AnyAsync(u => u.LoginName == loginName, ct))
        {
            return Results.Ok(ApiResult.Fail("登录名已被使用"));
        }

        var now = Infrastructure.BeijingClock.Now;
        var user = new PortalUser
        {
            LoginName = loginName,
            PasswordHash = PasswordHasher.Hash(req.Password),
            SecurityStamp = AuthSession.NewStamp(),
            CustomerName = req.CustomerName?.Trim(),
            // 证件类型/证件号不再采集(个人信息最小化);实体列保留,仅为展示存量老数据
            MobilePhone = req.MobilePhone.Trim(),
            Email = req.Email?.Trim(),
            Level = req.Level,
            CompanyName = req.CompanyName?.Trim(),
            CompanyTaxNo = req.CompanyTaxNo?.Trim(),
            Bio = req.Bio?.Trim(),
            // 注册即入审核队列:前后台一体过闸(方案 §三-2),审核页随 P3 管理端域同批交付
            Status = PortalUserStatus.Pending,
            CreateTime = now,
            UpdateTime = now,
        };
        db.PortalUsers.Add(user);
        audit.Enqueue(user.Id, user.CustomerName ?? user.LoginName, "门户注册",
            $"注册门户账号(IP:{http.Connection.RemoteIpAddress?.ToString() ?? "未知"})");
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex)
        {
            // 审查 2026-09-08 A-9:并发双击穿透查重的兜底——唯一约束冲突转业务文案,
            // 而非落进全局异常处理器的通用 409
            if (ex.InnerException?.Message.Contains("23505") == true
                || ex.InnerException?.Message.Contains("duplicate key", StringComparison.OrdinalIgnoreCase) == true)
            {
                return Results.Ok(ApiResult.Fail("登录名已被使用"));
            }

            throw;
        }
        return Results.Ok(ApiResult.Ok("注册成功,请等待审核通过后登录"));
    }

    private static async Task<IResult> LoginAsync(
        PortalLoginRequest req,
        HttpContext http,
        XsBigDataDbContext db,
        AuditService audit,
        LoginAttemptGuard loginGuard,
        AltchaGuard altcha,
        CancellationToken ct)
    {
        // 同 register:L-3 口径,JSON content-type 前提显式钉死
        if (http.Request.ContentType?.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) != true)
        {
            return Results.Json(ApiResponse<PortalSessionUser>.Fail("不支持的请求内容类型"), statusCode: 415);
        }

        if (!await altcha.VerifyAsync(req.Altcha, db, ct))
        {
            // 文案分档:未附 payload = 还没做人机验证;附了但未过 = 提示重试(与管理端登录同口径)
            return Results.Ok(ApiResponse<PortalSessionUser>.Fail(AltchaGuard.DescribeFailure(req.Altcha)));
        }

        var ip = http.Connection.RemoteIpAddress?.ToString();

        // 失败锁定(与管理端共用 PG 限流表,键带 realm 维度隔离——审查 XS-SEC-04:
        // 此前撞名共享计数,匿名者可借门户端点把管理端 admin 锁 15 分钟)
        var verdict = await loginGuard.CheckAsync(LoginAttemptGuard.RealmPortal, req.LoginName, ip, ct);
        if (!verdict.Allowed)
        {
            return Results.Ok(ApiResponse<PortalSessionUser>.Fail("尝试次数过多,请稍后再试"));
        }

        var user = await db.PortalUsers.AsNoTracking().FirstOrDefaultAsync(u => u.LoginName == req.LoginName, ct);

        // 恒定时间:账号不存在也执行等价 Argon2id 计算(对齐 AuthEndpoints;哈希被重置为
        // null 的存量账号走同一兜底,不构成可枚举的差异)
        var verified = PasswordHasher.Verify(req.Password, user?.PasswordHash ?? DummyHash);
        if (user is null || !verified)
        {
            await loginGuard.RecordFailureAsync(LoginAttemptGuard.RealmPortal, req.LoginName, ip, ct);
            // 门户字段全叫"登录名",失败文案同步;统一失败口径不变(防枚举语义不回退)
            return Results.Ok(ApiResponse<PortalSessionUser>.Fail("登录名或密码错误"));
        }

        // 先验密码再报审核状态:不向持错误密码者泄露账号审核信息
        if (user.Status != PortalUserStatus.Approved)
        {
            return Results.Ok(ApiResponse<PortalSessionUser>.Fail(
                user.Status == PortalUserStatus.Pending
                    ? "账号审核中,请等待审核通过后再登录"
                    : $"账号审核未通过:{user.RejectReason ?? "请联系管理员"}"));
        }

        await loginGuard.RecordSuccessAsync(LoginAttemptGuard.RealmPortal, req.LoginName, ct);
        await http.SignInAsync(PortalAuth.SchemeName, BuildPrincipal(user));
        await audit.LogAsync(user.Id, user.CustomerName ?? user.LoginName, "门户登录",
            $"登录门户(IP:{ip ?? "未知"})", ct);
        return Results.Ok(ApiResponse<PortalSessionUser>.Ok(PortalSessionUser.From(user)));
    }

    private static async Task<IResult> LogoutAsync(
        HttpContext http, XsBigDataDbContext db, AuditService audit, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        // 身份读自门户方案(默认方案是管理端 XS.Auth)
        var auth = await http.AuthenticateAsync(PortalAuth.SchemeName);
        var principal = auth.Principal;
        if (int.TryParse(principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var pid))
        {
            // 登出轮换安全戳(与门户改密口径一致,AuthSession.NewStamp 同源):被拷贝的会话
            // Cookie 在登出后随会话回查失效。先轮换再 SignOut;轮换失败不阻断登出(仅记日志)。
            // AuthSession.RotateUserAsync 只作用于管理端 users 表,门户对 PortalUsers 条件更新
            try
            {
                await db.PortalUsers
                    .Where(u => u.Id == pid)
                    .ExecuteUpdateAsync(s => s.SetProperty(u => u.SecurityStamp, AuthSession.NewStamp()), ct);
            }
            catch (Exception ex)
            {
                loggerFactory.CreateLogger(typeof(PortalAuthEndpoints))
                    .LogWarning(ex, "门户登出轮换安全戳失败(用户 {UserId})", pid);
            }

            await http.SignOutAsync(PortalAuth.SchemeName);
            await audit.LogAsync(pid, principal!.FindFirstValue(ClaimTypes.Name) ?? string.Empty,
                "门户登录", "退出了门户", ct);
        }

        return Results.Ok(ApiResult.Ok());
    }

    private static async Task<IResult> MeAsync(HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        // 审查 XS-SEC-01:默认方案是管理端 XS.Auth,必须显式按门户方案认证,避免以管理端 id 命中门户表
        var auth = await http.AuthenticateAsync(PortalAuth.SchemeName);
        var userId = int.TryParse(auth.Principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;
        var user = await db.PortalUsers.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        return user is { Status: PortalUserStatus.Approved }
            ? Results.Ok(ApiResponse<PortalProfile>.Ok(new PortalProfile(
                user.Id, user.LoginName, user.CustomerName, user.IdCardType, user.IdCardNo,
                user.MobilePhone, user.Email, user.Level, user.CompanyName, user.CompanyTaxNo, user.Bio, user.Status)))
            : Results.Unauthorized();
    }

    /// <summary>
    /// 门户票据 claims:id / 登录名 / 用户类型 / 安全戳 / 会话起点;会话回查时按库内最新值重建。
    /// origClaim 为登录时刻(xs:orig,门户 30 天绝对上限的判定基准,见 PortalSessionValidator):
    /// 登录/改密传 null 取当前时刻,回查重建传存量值原样携带(重建不得刷新会话起点)。
    /// </summary>
    internal static ClaimsPrincipal BuildPrincipal(PortalUser user, string? origClaim = null)
    {
        var identity = new ClaimsIdentity(PortalAuth.SchemeName);
        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, user.Id.ToString(CultureInfo.InvariantCulture)));
        identity.AddClaim(new Claim(ClaimTypes.Name, user.LoginName));
        identity.AddClaim(new Claim(PortalAuth.LevelClaimType, ((int)user.Level).ToString(CultureInfo.InvariantCulture)));
        AuthSession.AddStampClaim(identity, user.SecurityStamp);
        identity.AddClaim(new Claim(AuthSession.OrigClaimType, origClaim ?? AuthSession.NewOrigClaim()));
        return new ClaimsPrincipal(identity);
    }

    /// <summary>资料修改:仅开放展示性字段,成功后返回最新资料。</summary>
    private static async Task<IResult> UpdateMeAsync(
        PortalProfileUpdateRequest req, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var user = await LoadApprovedUserAsync(http, db, ct);
        if (user is null)
        {
            return Results.Unauthorized();
        }

        user.CustomerName = req.CustomerName?.Trim();
        user.Email = req.Email?.Trim();
        user.CompanyName = req.CompanyName?.Trim();
        user.CompanyTaxNo = req.CompanyTaxNo?.Trim();
        user.Bio = req.Bio?.Trim();
        user.UpdateTime = Infrastructure.BeijingClock.Now;
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResponse<PortalProfile>.Ok(new PortalProfile(
            user.Id, user.LoginName, user.CustomerName, user.IdCardType, user.IdCardNo,
            user.MobilePhone, user.Email, user.Level, user.CompanyName, user.CompanyTaxNo, user.Bio, user.Status)));
    }

    /// <summary>改密:旧密码恒定时间校验 + 新密码走统一策略;成功后当前会话换发新票据。</summary>
    private static async Task<IResult> ChangePasswordAsync(
        PortalChangePasswordRequest req, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        var user = await LoadApprovedUserAsync(http, db, ct);
        if (user is null)
        {
            return Results.Unauthorized();
        }

        // 哈希为 null = 口令已被批量重置(见 ResetLegacyPasswordHashes 迁移),与密码错同文案
        if (user.PasswordHash is null || !PasswordHasher.Verify(req.OldPassword, user.PasswordHash))
        {
            return Results.Ok(ApiResult.Fail("原密码不正确"));
        }

        // 新密码全量策略校验:旧密码已在上方验明正确;比对登录名 + 违禁词实时读词
        if (PasswordPolicy.ValidateForAccount(user.LoginName, req.NewPassword, req.OldPassword,
                await PasswordPolicySetting.LoadCustomTokensAsync(db, ct)) is { } policyError)
        {
            return Results.Ok(ApiResult.Fail(policyError));
        }

        user.PasswordHash = PasswordHasher.Hash(req.NewPassword);
        user.SecurityStamp = AuthSession.NewStamp();
        user.UpdateTime = Infrastructure.BeijingClock.Now;
        audit.Enqueue(user.Id, user.CustomerName ?? user.LoginName, "门户改密", "修改了门户登录密码");
        await db.SaveChangesAsync(ct);
        await http.SignInAsync(PortalAuth.SchemeName, BuildPrincipal(user));
        // 与管理端改密成功文案对齐(2026-10-13 同文)
        return Results.Ok(ApiResult.Ok("密码已修改,其他设备的登录已失效"));
    }

    private static async Task<PortalUser?> LoadApprovedUserAsync(HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var auth = await http.AuthenticateAsync(PortalAuth.SchemeName);
        var user = int.TryParse(auth.Principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var uid)
            ? await db.PortalUsers.FirstOrDefaultAsync(u => u.Id == uid, ct)
            : null;
        return user is { Status: PortalUserStatus.Approved } ? user : null;
    }
}
