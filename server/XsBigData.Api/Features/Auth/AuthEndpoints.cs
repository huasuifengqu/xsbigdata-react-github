using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using Altcha;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Features.Menus;
using XsBigData.Api.Features.Settings;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Auth;

/// <summary>认证端点:登录 / 登出 / 当前用户(含动态菜单与权限码,前端路由的唯一数据源)/ 切换当前基地。</summary>
public static class AuthEndpoints
{
    /// <summary>
    /// 恒定时间兜底哈希(原报告第 4 条):用户不存在时也对其跑一次等价 Argon2id 计算,
    /// 避免「用户不存在即短路」造成响应时间差,进而被用来探测用户名是否存在。
    /// 走 <see cref="PasswordHasher"/> 与真实密码同一套参数档,保证两类失败耗时一致;
    /// 静态字段在启动期(首次调用 MapAuthEndpoints 时)完成初始化,不占首次请求耗时。
    /// </summary>
    private static readonly string DummyHash = PasswordHasher.Hash("xsbigdata-timing-equalizer");

    /// <summary>setup 窗口端点独立限流档:5 次/分/IP(档位注册见 Program.cs,分区键经 RemoteIpKeys 归一化)。</summary>
    public const string SetupRateLimitPolicyName = "setup-tight";

    /// <summary>
    /// 登录/验证码共用宽松档:30 次/分/IP(档位注册见 Program.cs)。安全审查 2026-09-28(B8):
    /// 此前登录端点无独立请求速率档,锁定中的请求每次仍要跑 1-2 次锁定表查询,
    /// 海量 IP + 随机用户名即构成低成本 DB 负载放大——本档把常规滥用挡在锁定判定之前。
    /// </summary>
    public const string LoginRateLimitPolicyName = "auth-login";

    /// <summary>
    /// 触发图形验证码前允许的无验证码失败次数(审查 2026-09-28 B5,渐进式:
    /// 锁定阈值 5 次之前先要求验证码,防定向锁号与低速口令喷洒;已失败次数由
    /// LoginAttemptGuard 的 RemainingAttempts 反推)。
    /// </summary>
    private const int CaptchaFreeAttempts = 3;

    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/auth").WithTags("认证");

        // 安全审查 S1:已设全局兜底授权策略(默认拒绝),匿名端点必须显式 AllowAnonymous
        group.MapPost("/login", LoginAsync).AllowAnonymous()
            .RequireRateLimiting(LoginRateLimitPolicyName)
            .ProducesEnvelope<LoginResult>();
        // ALTCHA 挑战签发(2026-10-04 替代图形验证码):匿名但与登录共用 30 次/分/IP 档,
        // 签发无服务端状态。返回裸 JSON(信封外)——altcha-widget 自行 fetch 本端点并按
        // {parameters, signature} 解析,包 ApiResponse 信封反而让 widget 解析失败;
        // ExcludeFromDescription:挑战载荷供 widget 直连,不属于前端契约面(信封体系外的
        // 端点会被契约生成器按"绕开单源"拦下,排除即双免)
        group.MapGet("/captcha", CaptchaAsync).AllowAnonymous()
            .RequireRateLimiting(LoginRateLimitPolicyName)
            .ExcludeFromDescription();
        // 安全审查 S1:logout 补挂授权——登出属会话操作,匿名调用无意义且可被用于刷审计
        group.MapPost("/logout", LogoutAsync).RequireAuthorization()
            .ProducesEnvelope();
        group.MapGet("/me", MeAsync).RequireAuthorization()
            .ProducesEnvelope<MeResponse>();
        group.MapPost("/current-base", CurrentBaseAsync).RequireAuthorization()
            .ProducesEnvelope();
        // 自助改密(B7):旧密码校验 + 统一策略 + 安全戳轮换,口径对齐门户 ChangePasswordAsync
        group.MapPost("/password", ChangePasswordAsync).RequireAuthorization()
            .ProducesEnvelope();
        // 首次运行初始化:GET 匿名可探测,POST 仅在 admin 未设密码时可用(见 SetupAsync);
        // setup 与 login 同款豁免 CSRF 中间件——开发期页面由 vite 提供,匿名阶段拿不到令牌对。
        // 安全审查(2026-09-28):两枚端点永久匿名暴露,独立收紧限流(5 次/分/IP,setup-tight),
        // 与登录的 PG 失败锁定互补——先到先得的初始化窗口被抢先利用的代价不可逆
        group.MapGet("/setup-state", SetupStateAsync).AllowAnonymous()
            .RequireRateLimiting(SetupRateLimitPolicyName)
            .ProducesEnvelope<SetupStateResponse>();
        group.MapPost("/setup", SetupAsync).AllowAnonymous()
            .RequireRateLimiting(SetupRateLimitPolicyName)
            .ProducesEnvelope<MeResponse>();
        // 登录二步验证(两步验证批次):匿名收码收口——票据在密码验证通过后铸造,本端点验码后
        // 走与直登同一套签发段。豁免 CSRF 中间件的前提与 login 同款(见 Program.cs):匿名无会话
        // 可伪造 + 跨站表单发不出 JSON,端点内 content-type 校验钉死;挂 auth-login 限流档 +
        // 用户级失败预算闸(TwoFactorService)封住验码爆破面
        group.MapPost("/2fa/verify", TwoFactorVerifyAsync).AllowAnonymous()
            .RequireRateLimiting(LoginRateLimitPolicyName)
            .ProducesEnvelope<LoginResult>();
        // 两步验证自助管理(登录态):绑定向导两步 + 状态感知 + 验密关闭。
        // setup 对已启用账号拒绝(重绑 = 无凭据换因子,与关闭等价,不得绕开密码闸);
        // disable 密码错/未启用统一文案,不构成「该账号是否开着 2FA」的状态探针
        group.MapPost("/account/2fa/setup", TwoFactorSetupAsync).RequireAuthorization()
            .ProducesEnvelope<TwoFactorSetup>();
        group.MapPost("/account/2fa/confirm", TwoFactorConfirmAsync).RequireAuthorization()
            .ProducesEnvelope<TwoFactorConfirmResult>();
        group.MapGet("/account/2fa/status", TwoFactorStatusAsync).RequireAuthorization()
            .ProducesEnvelope<TwoFactorStatusResult>();
        group.MapPost("/account/2fa/disable", TwoFactorDisableAsync).RequireAuthorization()
            .ProducesEnvelope();
        // 密码策略文案(密码方案批次 3):匿名可达——setup 首启页在登录前就要拉取文案展示,
        // 挂授权会被前端 401 拦截器整页弹 /login,首启流程死锁;文案只描述规则类别,无敏感面。
        // 复用 auth-login 限流档(30 次/分/IP)挡滥刷
        group.MapGet("/password-policy", PasswordPolicyAsync).AllowAnonymous()
            .RequireRateLimiting(LoginRateLimitPolicyName)
            .ProducesEnvelope<PasswordPolicyDescription>();
        // 随机口令建议(密码方案批次 3):登录态即可(不挂权限码——改密是全员自助能力,
        // AuthEndpoints 不引权限依赖),产物经 PasswordRandomizer 生成并过滤自定义违禁词,
        // 保证拿到即可保存;改密类设密入口仍做全量策略校验,本端点只是建议器
        group.MapGet("/password-policy/random", RandomPasswordAsync).RequireAuthorization()
            .RequireRateLimiting(LoginRateLimitPolicyName)
            .ProducesEnvelope<PasswordRandomSuggestion>();

        return app;
    }

    public sealed record LoginRequest(
        [Required, MaxLength(64)] string Username = null!,
        [Required, MaxLength(128)] string Password = null!,
        // 渐进人机验证(ALTCHA PoW,B5 语义保留):平时可不带;失败次数达阈值后缺失/错误即被拒
        [MaxLength(4096)] string? Altcha = null);

    /// <summary>自助改密(B7):旧密码校验 + 新密码走统一策略;成功后当前会话换发新票据。</summary>
    public sealed record ChangePasswordRequest(
        [Required, MaxLength(128)] string OldPassword = null!,
        [Required, MaxLength(128)] string NewPassword = null!);

    public sealed record MeUser(int Id, string Username, string DisplayName, IReadOnlyList<string> Roles);

    public sealed record MeScopeItem(int Id, string Name);

    /// <summary>按基地数据范围(前端切换器/菜单收缩的唯一数据源)。Bases = 可选集,排序同 /api/bases/items。</summary>
    public sealed record MeScope(bool ScopeAll, IReadOnlyList<MeScopeItem> Bases, int? CurrentBaseId);

    public sealed record MeResponse(
        MeUser User, IReadOnlyList<string> Permissions, List<MenuNode> Menus, MeScope Scope);

    public sealed record CurrentBaseRequest(int? BaseId);

    /// <summary>首次运行检测响应:Required=true 时前端引导至设置页而非登录页。</summary>
    public sealed record SetupStateResponse(bool Required);

    public sealed record SetupRequest(
        [Required, MaxLength(128)] string Password = null!);

    /// <summary>
    /// login 端点 data 形态(两步验证批次):未启用 2FA = Me 填实 + requiresTwoFactor=false
    /// (与直登同形态);已启用 2FA = Me=null + requiresTwoFactor=true + 一次性票据(5 分钟),
    /// 由 POST /api/auth/2fa/verify 收码收口。
    /// </summary>
    public sealed record LoginResult(MeResponse? Me, bool RequiresTwoFactor, string? TwoFactorTicket);

    /// <summary>登录二步验证请求:票据 + 动态码(TOTP 6 位)或恢复码(XXXX-XXXX-XXXX-XXXX)。</summary>
    public sealed record TwoFactorVerifyRequest(
        [Required, MaxLength(128)] string Ticket = null!,
        [Required, MaxLength(64)] string Code = null!);

    /// <summary>绑定向导第二步请求:绑定会话票据 + 认证器当前显示的 6 位动态码。</summary>
    public sealed record TwoFactorConfirmRequest(
        [Required, MaxLength(128)] string SetupTicket = null!,
        [Required, MaxLength(64)] string Code = null!);

    /// <summary>绑定向导第二步回执:10 组明文恢复码,仅本次响应可见(刷新不可再看)。</summary>
    public sealed record TwoFactorConfirmResult(IReadOnlyList<string> RecoveryCodes);

    /// <summary>两步验证启用状态回执。</summary>
    public sealed record TwoFactorStatusResult(bool Enabled);

    /// <summary>随机口令建议载荷(密码方案批次 3):形如 XXXXX-XXXXX-XXXXX-XXXXX,
    /// 生成即合规(四类齐备、不命中内置词与自定义违禁词),前端仅做受控回填,采纳与否由提交时的全量校验把关。</summary>
    public sealed record PasswordRandomSuggestion(string Password);

    /// <summary>策略文案下发(管理端):文案常量见 <see cref="PasswordPolicy.Describe"/>。</summary>
    private static IResult PasswordPolicyAsync() =>
        Results.Ok(ApiResponse<PasswordPolicyDescription>.Ok(new(PasswordPolicy.Describe())));

    /// <summary>随机口令建议:实时读自定义违禁词传入生成器,产物不命中即不与策略端配置打架。</summary>
    private static async Task<IResult> RandomPasswordAsync(XsBigDataDbContext db, CancellationToken ct) =>
        Results.Ok(ApiResponse<PasswordRandomSuggestion>.Ok(
            new(PasswordRandomizer.Generate(await PasswordPolicySetting.LoadCustomTokensAsync(db, ct)))));

    /// <summary>自助关闭请求:当前登录密码(防会话被劫后一键拆除第二因子)。</summary>
    public sealed record TwoFactorDisableRequest([Required, MaxLength(128)] string Password = null!);

    private static async Task<IResult> LoginAsync(
        LoginRequest req,
        HttpContext http,
        XsBigDataDbContext db,
        AuditService audit,
        LoginAttemptGuard loginGuard,
        AltchaGuard altcha,
        TwoFactorService twoFactor,
        CancellationToken ct)
    {
        // 审查 L-3:本端点豁免 CSRF 中间件(Program.cs)的前提是"跨站表单发不出 application/json"。
        // 显式校验 content-type 把依赖钉死,防止日后把参数改为 [FromForm] 后豁免条件悄然失效
        if (http.Request.ContentType?.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) != true)
        {
            return Results.Json(ApiResponse<LoginResult>.Fail("不支持的请求内容类型"), statusCode: 415);
        }

        var ip = http.Connection.RemoteIpAddress?.ToString();

        // 原报告第 4 条:失败锁定。锁定中的尝试直接拒绝,不再查库/算哈希,也不写审计
        var verdict = await loginGuard.CheckAsync(LoginAttemptGuard.RealmManagement, req.Username, ip, ct);
        if (!verdict.Allowed)
        {
            return Results.Ok(ApiResponse<LoginResult>.Fail("尝试次数过多,请稍后再试"));
        }

        // 渐进人机验证(B5 语义保留):窗口内失败已达 CaptchaFreeAttempts 后,缺失/错误即拒。
        // 验证不通过不累计失败(对齐门户语义):nonce 一次性消费 + 本端点限流已封住爆破面,
        // 计失败只会让被定向攻击的受害者更快触锁
        var altchaRequired = verdict.RemainingAttempts != int.MaxValue
            && verdict.RemainingAttempts <= loginGuard.MaxFailedAttempts - CaptchaFreeAttempts;
        if (altchaRequired && !altcha.Verify(req.Altcha))
        {
            return Results.Ok(ApiResponse<LoginResult>.Fail("请完成人机验证后再登录"));
        }

        // 审查 2026-09-08 A-7:菜单/权限各自另查(LoadUserMenusAsync/PrincipalPermissions),
        // 登录路径只消费角色名——去掉 RoleMenus→Menu 四级 Include(笛卡尔积+变更跟踪),加 AsNoTracking
        var user = await db.Users
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Username == req.Username, ct);

        // 首次运行:bootstrap admin 尚未设置密码(Setup 流程未完成)。账号没在防爆破的对象,
        // 不做密码比对也不计失败,直接把调用方引向设置流程(setup-state 同款语义)
        if (user is { State: true } && user.PasswordHash is null)
        {
            return Results.Ok(ApiResponse<LoginResult>.Fail("管理员尚未设置密码,请先完成首次初始化"));
        }

        // 恒定时间:无论账号是否存在/停用,都执行一次等价 Argon2id 计算,消除用户名可枚举的时间差
        var verified = PasswordHasher.Verify(req.Password, user?.PasswordHash ?? DummyHash);
        if (user is not { State: true } || !verified)
        {
            await loginGuard.RecordFailureAsync(LoginAttemptGuard.RealmManagement, req.Username, ip, ct);
            // 失败也落审计(原报告低优先级项),量已被限流压到每键每窗口 MaxFailedAttempts 条
            await audit.LogAsync(0, req.Username, "系统登录", $"登录失败(IP:{ip ?? "未知"})", ct);
            return Results.Ok(ApiResponse<LoginResult>.Fail("用户名或密码错误"));
        }

        await loginGuard.RecordSuccessAsync(LoginAttemptGuard.RealmManagement, req.Username, ct);

        // 两步验证(批次 2):密码正确性已被证明(RecordSuccess 防爆破使命完成,锁定计数照常清零),
        // 但完整登录尚未成立——不签 Cookie、不写"登录了系统"审计(过了密码关未过二步,零登录痕迹),
        // 只把一次性二步票据交到刚证明持有人的请求上,由 POST /api/auth/2fa/verify 收码收口。
        // 2FA 的验码爆破预算另挂在用户级 15 分钟滚动窗(TwoFactorService),与 ALTCHA 判定无交叠
        if (user.TwoFactorSecret is not null)
        {
            return Results.Ok(ApiResponse<LoginResult>.Ok(
                new LoginResult(null, RequiresTwoFactor: true, twoFactor.CreateLoginChallenge(user.Id))));
        }

        await audit.LogAsync(user.Id, user.DisplayName, "系统登录", "登录了系统", ct);
        var me = await BuildSignedInResponseAsync(db, http, user, AuthSession.NewOrigClaim(), ct);
        return Results.Ok(ApiResponse<LoginResult>.Ok(new LoginResult(me, RequiresTwoFactor: false, null)));
    }

    /// <summary>ALTCHA 挑战签发:裸 JSON(信封外),altcha-widget 直连解析,前端契约不采集本端点。</summary>
    private static IResult CaptchaAsync(AltchaGuard altcha) =>
        Results.Json(altcha.Issue(), AltchaJson.SerializerOptions);

    private static async Task<IResult> SetupStateAsync(
        HttpContext http, XsBigDataDbContext db, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        // 审查 2026-09-28:匿名暴露面,调用即告警留痕(频率已由 setup-tight 限流压住),
        // 便于发现窗口期"有人在探测初始化入口"的异常
        loggerFactory.CreateLogger(typeof(AuthEndpoints)).LogWarning(
            "初始化窗口端点被调用(setup-state,IP:{Ip})", http.Connection.RemoteIpAddress?.ToString() ?? "未知");

        var required = await db.Users.AsNoTracking()
            .AnyAsync(u => u.Username == PrincipalPermissions.BuiltInAdminName
                && u.State && u.PasswordHash == null, ct);
        return Results.Ok(ApiResponse<SetupStateResponse>.Ok(new SetupStateResponse(required)));
    }

    /// <summary>
    /// 首次运行初始化:为尚未设置密码的 bootstrap admin 设定密码并直接建立会话。
    /// 仅在 admin 未设密码时可用,设置后本端点即永久失效(经典 first-run 模式;
    /// 内网部署下先到先得,部署后应尽快完成设置)。密码校验与用户管理同源(PasswordPolicy)。
    /// CSRF 豁免依据同 LoginAsync(匿名无会话可伪造 + 跨站表单发不出 JSON,端点内显式钉死 content-type)。
    /// </summary>
    private static async Task<IResult> SetupAsync(
        SetupRequest req,
        HttpContext http,
        XsBigDataDbContext db,
        AuditService audit,
        LoginAttemptGuard loginGuard,
        ILoggerFactory loggerFactory,
        CancellationToken ct)
    {
        // 审查 2026-09-28:初始化端点被调即告警留痕(匿名暴露面,窗口期先到先得);
        // 本类是 static class 不能作 ILogger<> 类型参数,用工厂按类型名创建同类别 logger
        var logger = loggerFactory.CreateLogger(typeof(AuthEndpoints));
        logger.LogWarning("初始化窗口端点被调用(setup,IP:{Ip})", http.Connection.RemoteIpAddress?.ToString() ?? "未知");

        // 审查 L-3:本端点豁免 CSRF 中间件(Program.cs)的前提是"跨站表单发不出 application/json"。
        // 显式校验 content-type 把依赖钉死,防止日后把参数改为 [FromForm] 后豁免条件悄然失效
        if (http.Request.ContentType?.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) != true)
        {
            return Results.Json(ApiResponse<MeResponse>.Fail("不支持的请求内容类型"), statusCode: 415);
        }

        // 与登录同一套失败锁定:防止把本端点当爆破靶/审计表刷子(虽然设置一次后即失效)
        var ip = http.Connection.RemoteIpAddress?.ToString();
        var verdict = await loginGuard.CheckAsync(LoginAttemptGuard.RealmManagement, PrincipalPermissions.BuiltInAdminName, ip, ct);
        if (!verdict.Allowed)
        {
            return Results.Ok(ApiResponse<MeResponse>.Fail("尝试次数过多,请稍后再试"));
        }

        // 口令强度策略全量校验:username=内置 admin(密码不得含登录账号),首启无可比旧明文
        if (PasswordPolicy.ValidateForAccount(PrincipalPermissions.BuiltInAdminName, req.Password, null,
                await PasswordPolicySetting.LoadCustomTokensAsync(db, ct)) is { } policyError)
        {
            return Results.Ok(ApiResponse<MeResponse>.Fail(policyError));
        }

        var admin = await db.Users
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Username == PrincipalPermissions.BuiltInAdminName, ct);
        if (admin is not { State: true } || admin.PasswordHash is not null)
        {
            return Results.Ok(ApiResponse<MeResponse>.Fail("管理员密码已设置或账号不存在,初始化不可用"));
        }

        admin.PasswordHash = PasswordHasher.Hash(req.Password);
        // 安全戳轮换:吊销可能残留的旧会话(首次运行本无会话,防御手工改库等边缘情况)
        admin.SecurityStamp = Guid.NewGuid().ToString("N");
        audit.Enqueue(admin.Id, admin.DisplayName, "系统登录", $"初始化设置了管理员密码(IP:{ip ?? "未知"})");
        await db.SaveChangesAsync(ct);
        await loginGuard.RecordSuccessAsync(LoginAttemptGuard.RealmManagement, admin.Username, ct);
        // 安全审查 2026-09-28:初始化成功属低频高危事件,Error 级留痕便于告警采集直接捕获
        logger.LogError("首次初始化完成:管理员密码已设置(IP:{Ip})", ip ?? "未知");
        var me = await BuildSignedInResponseAsync(db, http, admin, AuthSession.NewOrigClaim(), ct);
        return Results.Ok(ApiResponse<MeResponse>.Ok(me));
    }

    /// <summary>
    /// 自助改密(2026-09-28 攻击面审查 B7):旧密码校验 + 新密码走统一 PasswordPolicy,
    /// 轮换安全戳吊销其他会话后当前会话换发新票据。此前管理端口令生命周期完全依赖管理员
    /// 重置,用户改不掉疑似泄露的口令。口径对齐门户 ChangePasswordAsync。
    /// </summary>
    private static async Task<IResult> ChangePasswordAsync(
        ChangePasswordRequest req, HttpContext http, XsBigDataDbContext db, AuditService audit, CancellationToken ct)
    {
        var (id, name) = CurrentUser(http);
        if (id <= 0)
        {
            return Results.Unauthorized();
        }

        var user = await db.Users
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is not { State: true } || user.PasswordHash is null)
        {
            return Results.Unauthorized();
        }

        if (!PasswordHasher.Verify(req.OldPassword, user.PasswordHash))
        {
            return Results.Ok(ApiResult.Fail("原密码不正确"));
        }

        // 新密码全量策略校验:旧密码已在上方验明正确,传明文做「不得与旧密码相同」比对
        if (PasswordPolicy.ValidateForAccount(user.Username, req.NewPassword, req.OldPassword,
                await PasswordPolicySetting.LoadCustomTokensAsync(db, ct)) is { } policyError)
        {
            return Results.Ok(ApiResult.Fail(policyError));
        }

        user.PasswordHash = PasswordHasher.Hash(req.NewPassword);
        user.SecurityStamp = AuthSession.NewStamp();
        audit.Enqueue(id, name, "系统登录", "修改了自己的登录密码");
        await db.SaveChangesAsync(ct);
        // 换发新票据:安全戳已轮换,旧票据(含其他设备)随回查失效,本会话以新戳续用
        var me = await BuildSignedInResponseAsync(db, http, user, AuthSession.NewOrigClaim(), ct);
        return Results.Ok(ApiResponse<MeResponse>.Ok(me));
    }

    /// <summary>登录二步验证(匿名):动态码或恢复码二选一,通过即消费票据 + 补登录审计 +
    /// 完整签发——与密码直登收敛同一签发出口(见 <see cref="BuildSignedInResponseAsync"/>)。
    /// 票据已死(过期/作废/账号态已变)统一走信封 Code=TwoFactorTicketInvalid,前端按机器码
    /// 回退密码步。会话语义:两步验证只在登录瞬间消费,不进 claim、不轮换安全戳。</summary>
    private static async Task<IResult> TwoFactorVerifyAsync(
        TwoFactorVerifyRequest req,
        HttpContext http,
        XsBigDataDbContext db,
        AuditService audit,
        TwoFactorService twoFactor,
        CancellationToken ct)
    {
        // 审查 L-3 同款:本端点豁免 CSRF 中间件(Program.cs)的前提是"跨站表单发不出 application/json",
        // content-type 显式校验把豁免前提钉死
        if (http.Request.ContentType?.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) != true)
        {
            return Results.Json(ApiResponse<LoginResult>.Fail("不支持的请求内容类型"), statusCode: 415);
        }

        var (ok, error, userId, errorCode) = await twoFactor.VerifyLoginAsync(req.Ticket, req.Code, ct);
        if (!ok)
        {
            return Results.Ok(ApiResponse<LoginResult>.Fail(error, errorCode));
        }

        // 二步通过到签发之间账号可能被停用/删除——竞态兜底按票据已死口径回(前端回密码步)
        var user = await db.Users
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is not { State: true })
        {
            return Results.Ok(ApiResponse<LoginResult>.Fail("登录验证已失效,请重新登录",
                TwoFactorService.TicketInvalidCode));
        }

        // 补登录审计:完整登录此刻成立(密码关在铸票据时已过,此处只补「登录了系统」的留痕)
        await audit.LogAsync(user.Id, user.DisplayName, "系统登录", "登录了系统", ct);
        var me = await BuildSignedInResponseAsync(db, http, user, AuthSession.NewOrigClaim(), ct);
        return Results.Ok(ApiResponse<LoginResult>.Ok(new LoginResult(me, RequiresTwoFactor: false, null)));
    }

    /// <summary>绑定向导第一步:铸一次性绑定会话(5 分钟),返回 otpauth URI 与手工录入串。
    /// 已启用即拒(重绑与关闭等价,正路 = 先验密码关闭再重绑)。</summary>
    private static async Task<IResult> TwoFactorSetupAsync(
        HttpContext http, TwoFactorService twoFactor, CancellationToken ct)
    {
        var (id, _) = CurrentUser(http);
        if (id <= 0)
        {
            return Results.Unauthorized();
        }

        var (ok, error, setup) = await twoFactor.BeginSetupAsync(id, ct);
        return ok
            ? Results.Ok(ApiResponse<TwoFactorSetup>.Ok(setup!))
            : Results.Ok(ApiResponse<TwoFactorSetup>.Fail(error));
    }

    /// <summary>绑定向导第二步:验当前窗口码,通过即 seed 加密落库 + 一次性下发 10 组明文恢复码
    /// (刷新不可再看)。绑定会话已死走信封 Code=TwoFactorSetupSessionInvalid,前端原位重铸会话。</summary>
    private static async Task<IResult> TwoFactorConfirmAsync(
        TwoFactorConfirmRequest req, HttpContext http, TwoFactorService twoFactor, CancellationToken ct)
    {
        var (id, _) = CurrentUser(http);
        if (id <= 0)
        {
            return Results.Unauthorized();
        }

        var (ok, error, errorCode, codes) = await twoFactor.ConfirmSetupAsync(id, req.SetupTicket, req.Code, ct);
        return ok
            ? Results.Ok(ApiResponse<TwoFactorConfirmResult>.Ok(new TwoFactorConfirmResult(codes!)))
            : Results.Ok(ApiResponse<TwoFactorConfirmResult>.Fail(error, errorCode));
    }

    /// <summary>两步验证启用状态感知(seed 在列即已启用,前端登录前/向导入口消费)。</summary>
    private static async Task<IResult> TwoFactorStatusAsync(
        HttpContext http, TwoFactorService twoFactor, CancellationToken ct)
    {
        var (id, _) = CurrentUser(http);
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
        var (id, _) = CurrentUser(http);
        if (id <= 0)
        {
            return Results.Unauthorized();
        }

        var (ok, error) = await twoFactor.DisableAsync(id, req.Password, ct);
        return ok
            ? Results.Ok(ApiResult.Ok("两步验证已关闭"))
            : Results.Ok(ApiResult.Fail(error));
    }

    /// <summary>
    /// 签发段单一出口(密码直登/首次初始化/改密/二步通过四条路径共用):签发会话 Cookie 并组装
    /// Me 响应载荷。信封包装与响应类型(login 包 LoginResult,其余包 MeResponse)由调用方决定。
    /// 调用方已完成限流、凭证校验与登录留痕。
    /// </summary>
    private static async Task<MeResponse> BuildSignedInResponseAsync(
        XsBigDataDbContext db, HttpContext http, User user, string origClaim, CancellationToken ct)
    {
        // xs:base 默认值:非全域 = 关联基地 BaseId 最小者;全域/无关联不签(null = 合并视图)
        var scopeAll = await IsScopeAllAsync(db, user, ct);
        var defaultBase = scopeAll
            ? default(int?)
            : await db.UserBases.AsNoTracking()
                .Where(ub => ub.UserId == user.Id)
                .OrderBy(ub => ub.BaseId)
                .Select(ub => (int?)ub.BaseId)
                .FirstOrDefaultAsync(ct);
        var identity = await BuildIdentityAsync(db, user, defaultBase, origClaim, ct);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity));

        var menus = await LoadUserMenusAsync(db, user, ct);
        var roles = user.UserRoles.Select(ur => ur.Role!.Name).Distinct().ToList();
        var scope = await BuildMeScopeAsync(db, user, scopeAll, defaultBase, ct);
        return new MeResponse(
            new MeUser(user.Id, user.Username, user.DisplayName, roles),
            [.. PrincipalPermissions.OfPrincipal(new ClaimsPrincipal(identity))],
            menus,
            scope);
    }

    private static async Task<IResult> LogoutAsync(
        HttpContext http,
        XsBigDataDbContext db,
        AuditService audit,
        ILoggerFactory loggerFactory,
        CancellationToken ct)
    {
        var (id, name) = CurrentUser(http);
        if (id > 0)
        {
            // 登出轮换安全戳(与改密口径一致,AuthSession.RotateUserAsync 同源):被拷贝的
            // 会话 Cookie 在登出后随会话回查失效。先轮换再 SignOut;轮换失败不阻断登出(仅记日志)
            try
            {
                await AuthSession.RotateUserAsync(db, id, ct);
            }
            catch (Exception ex)
            {
                loggerFactory.CreateLogger(typeof(AuthEndpoints)).LogWarning(ex, "登出轮换安全戳失败(用户 {UserId})", id);
            }
        }

        await http.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        if (id > 0)
        {
            await audit.LogAsync(id, name, "系统登录", "退出了系统", ct);
        }

        return Results.Ok(ApiResult.Ok());
    }

    private static async Task<IResult> MeAsync(
        HttpContext http,
        XsBigDataDbContext db,
        CancellationToken ct)
    {
        var (id, _) = CurrentUser(http);
        if (id <= 0)
        {
            return Results.Unauthorized();
        }

        // 审查 2026-09-08 A-7:同登录路径,去掉未消费的 RoleMenus→Menu 四级 Include
        var user = await db.Users
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null || !user.State)
        {
            return Results.Unauthorized();
        }

        var permissions = await PrincipalPermissions.OfUserAsync(db, user.Id, user.Username, ct);
        var roles = user.UserRoles.Select(ur => ur.Role!.Name).Distinct().ToList();
        var menus = await LoadUserMenusAsync(db, user, ct);
        var scopeAll = await IsScopeAllAsync(db, user, ct);
        var claimedBase = int.TryParse(http.User.FindFirstValue(AuthSession.BaseClaimType), out var cb) ? (int?)cb : null;
        var scope = await BuildMeScopeAsync(db, user, scopeAll, claimedBase, ct);

        return Results.Ok(ApiResponse<MeResponse>.Ok(
            new MeResponse(new MeUser(user.Id, user.Username, user.DisplayName, roles), [.. permissions], menus, scope)));
    }

    /// <summary>
    /// 切换当前基地(BaseId=null = 回到合并视图/全域)。用同一安全戳重签 Cookie,不吊销其他会话;
    /// 已知简化:其他标签页不广播切换事件,刷新后生效。
    /// </summary>
    private static async Task<IResult> CurrentBaseAsync(
        CurrentBaseRequest req, HttpContext http, XsBigDataDbContext db, CancellationToken ct)
    {
        var (id, _) = CurrentUser(http);
        var user = id <= 0 ? null : await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is not { State: true })
        {
            return Results.Unauthorized();
        }

        if (req.BaseId is { } target)
        {
            var selectable = await IsBaseSelectableAsync(db, user, target, ct);
            if (!selectable)
            {
                return Results.BadRequest(ApiResult.Fail("基地不在可选范围内"));
            }
        }

        // 切换基地重签票据时原样携带会话起点:切基地属会话内操作,不得借机刷新 xs:orig
        // 延长绝对会话上限;存量票据(部署前签发)无该 claim,回落当前时刻,自然老化
        var origClaim = http.User.FindFirstValue(AuthSession.OrigClaimType) ?? AuthSession.NewOrigClaim();
        var identity = await BuildIdentityAsync(db, user, req.BaseId, origClaim, ct);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity));
        return Results.Ok(ApiResult.Ok());
    }

    /// <summary>全域判定:内置 admin(与 PrincipalPermissions 超管口径一致)或任一启用角色勾了 DataScopeAll。</summary>
    private static async Task<bool> IsScopeAllAsync(XsBigDataDbContext db, User user, CancellationToken ct) =>
        user.Username == PrincipalPermissions.BuiltInAdminName
        || await db.UserRoles.AsNoTracking()
            .AnyAsync(ur => ur.UserId == user.Id && ur.Role!.State && ur.Role.DataScopeAll, ct);

    /// <summary>基地是否在该用户可选集内(非全域=关联∩启用;全域=存在且启用)。</summary>
    private static async Task<bool> IsBaseSelectableAsync(XsBigDataDbContext db, User user, int baseId, CancellationToken ct) =>
        user.Username == PrincipalPermissions.BuiltInAdminName || await IsScopeAllAsync(db, user, ct)
            ? await db.Bases.AsNoTracking().AnyAsync(b => b.Id == baseId && b.State, ct)
            : await db.UserBases.AsNoTracking()
                .AnyAsync(ub => ub.UserId == user.Id && ub.BaseId == baseId && ub.Base!.State, ct);

    /// <summary>
    /// 构造登录票据(登录与切换当前基地共用,避免口径漂移):权限码 + 安全戳 + 当前基地 + 会话起点。
    /// currentBase 由调用方先行校验(IScopeAllAsync/IsBaseSelectableAsync);
    /// origClaim 为登录时刻(xs:orig,绝对会话上限的判定基准,见 SessionValidator),登录/改密传新值,
    /// 切换基地传存量值原样携带。
    /// </summary>
    private static async Task<ClaimsIdentity> BuildIdentityAsync(
        XsBigDataDbContext db, User user, int? currentBase, string origClaim, CancellationToken ct)
    {
        var permissions = await PrincipalPermissions.OfUserAsync(db, user.Id, user.Username, ct);
        var identity = new ClaimsIdentity(CookieAuthenticationDefaults.AuthenticationScheme);
        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()));
        identity.AddClaim(new Claim(ClaimTypes.Name, user.DisplayName));
        identity.AddClaim(new Claim(AppPermissions.UsernameClaimType, user.Username));
        AuthSession.AddStampClaim(identity, user.SecurityStamp);
        identity.AddClaim(new Claim(AuthSession.OrigClaimType, origClaim));
        foreach (var code in permissions)
        {
            identity.AddClaim(new Claim(AppPermissions.ClaimType, code));
        }

        if (currentBase is { } baseId)
        {
            identity.AddClaim(new Claim(AuthSession.BaseClaimType, baseId.ToString(CultureInfo.InvariantCulture)));
        }

        return identity;
    }

    /// <summary>MeScope:可选基地清单(排序同 /api/bases/items)+ 当前基地(claim 必须落在可选集,否则回落 null)。</summary>
    private static async Task<MeScope> BuildMeScopeAsync(
        XsBigDataDbContext db, User user, bool scopeAll, int? claimedBase, CancellationToken ct)
    {
        List<MeScopeItem> bases = scopeAll
            ? await db.Bases.AsNoTracking()
                .Where(b => b.State)
                .OrderBy(b => b.SortOrder).ThenBy(b => b.Id)
                .Select(b => new MeScopeItem(b.Id, b.Name))
                .ToListAsync(ct)
            : await db.UserBases.AsNoTracking()
                .Where(ub => ub.UserId == user.Id && ub.Base!.State)
                .OrderBy(ub => ub.Base!.SortOrder).ThenBy(ub => ub.BaseId)
                .Select(ub => new MeScopeItem(ub.BaseId, ub.Base!.Name))
                .ToListAsync(ct);

        var selectable = bases.Select(b => b.Id).ToHashSet();
        return new MeScope(scopeAll, bases, claimedBase is { } cb && selectable.Contains(cb) ? cb : null);
    }

    /// <summary>当前用户可见菜单树:启用角色勾选且启用的菜单(M/C/F 全量,前端按需消费)。</summary>
    private static async Task<List<MenuNode>> LoadUserMenusAsync(XsBigDataDbContext db, User user, CancellationToken ct)
    {
        if (user.Username == PrincipalPermissions.BuiltInAdminName)
        {
            var all = await db.Menus.AsNoTracking().Where(m => m.State).ToListAsync(ct);
            return MenuTree.Build(all);
        }

        var roleIds = user.UserRoles.Select(ur => ur.RoleId).ToList();
        var menus = await db.RoleMenus
            .Where(rm => roleIds.Contains(rm.RoleId) && rm.Role!.State)
            .Select(rm => rm.Menu!)
            .Where(m => m.State)
            .Distinct()
            .AsNoTracking()
            .ToListAsync(ct);
        return MenuTree.Build(menus);
    }

    private static (int Id, string Name) CurrentUser(HttpContext http)
    {
        var id = int.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var i) ? i : 0;
        return (id, http.User.FindFirstValue(ClaimTypes.Name) ?? string.Empty);
    }
}
