using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using System.Threading.RateLimiting;
using XsBigData.Api.Features.Alerts;
using XsBigData.Api.Features.Archives;
using XsBigData.Api.Features.Audit;
using XsBigData.Api.Features.Census;
using XsBigData.Api.Features.DeviceScreen;
using XsBigData.Api.Features.EtlGovernance;
using XsBigData.Api.Features.IndustryScreen;
using XsBigData.Api.Features.Power;
using XsBigData.Api.Features.Statistics;
using XsBigData.Api.Features.Auth;
using XsBigData.Api.Features.Devices;
using XsBigData.Api.Features.Menus;
using XsBigData.Api.Features.Portal;
using XsBigData.Api.Features.Roles;
using XsBigData.Api.Features.DeviceInfo;
using XsBigData.Api.Features.Weather;
using XsBigData.Api.Features.Settings;
using XsBigData.Api.Features.Users;
using XsBigData.Api.Bootstrap;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Alerting;
using XsBigData.Api.Infrastructure.Data;
using XsBigData.Api.Infrastructure.Partitioning;

var builder = WebApplication.CreateBuilder(args);

// 契约生成模式(构建期文档生成 / 手工产文档):环境变量 XS_CONTRACT_GEN=1(进默认配置源,
// 读配置一处两用)。dotnet-getdocument 会在构建进程里完整执行 Program.cs,而本应用有迁移/
// 种子/后台服务/监听——该模式下全部短路,只装配到"文档管线可解析"为止;
// MSBuild 侧防呆在 XsBigData.Api.csproj 的 _XsOpenApiContractGenGuard,机制细节见 OpenApiContractGeneration
var isContractGen = builder.Configuration["XS_CONTRACT_GEN"] == "1";
if (isContractGen)
    Console.WriteLine("契约生成模式:迁移/种子、后台服务与监听均已短路");

// 口令哈希参数定型(Argon2id,密码方案批次 1):默认档 m=64MiB/t=3/p=1(OWASP 推荐档);
// XsBigData:Argon2:MemoryKiB/TimeCost 有值即钳位定型(集成测试以 8192/1 降参跑真实算法路径,
// 生产不配置即默认档)。必须留在 builder 阶段:MapXxxEndpoints 触发端点类初始化时即派生
// DummyHash(恒时兜底哈希),晚于它定型会造成兜底哈希与真实哈希参数档不一致
var argon2MemoryKiB = builder.Configuration.GetValue("XsBigData:Argon2:MemoryKiB", 0);
var argon2TimeCost = builder.Configuration.GetValue("XsBigData:Argon2:TimeCost", 0);
if (argon2MemoryKiB > 0 || argon2TimeCost > 0)
{
    PasswordHasher.Configure(
        argon2MemoryKiB > 0 ? argon2MemoryKiB : 65_536,
        argon2TimeCost > 0 ? argon2TimeCost : 3);
}

// 手工产文档需要宿主启动一次(端点数据源在启动时才装配):只给回环 + 端口 0(OS 临时口),
// 不可外连、存活一瞬(StartAsync → 产文档 → StopAsync);构建期工具路径(主路径)在宿主启动前
// 就被工具中止,连这一瞬的绑定都不会发生。正常模式不在此设监听地址(保持既有默认行为)
if (isContractGen)
    builder.WebHost.UseUrls("http://127.0.0.1:0");

// 数据访问:EF Core 10 + Npgsql(scoped,每请求一上下文),全库 snake_case 命名
// 审查 N-30(2026-09-09):上下文池化——XsBigDataDbContext 构造仅收 DbContextOptions,满足池化条件;
// 每请求省一次上下文构建(模型已编译,池化主要省 DI/状态初始化)
builder.Services.AddSingleton<DbSeeder>();
// 审查 N-27(2026-09-09):响应压缩——大屏端点返回上万点 JSON、门户/SPA 静态资源收益明显;
// EnableForHttps=false:HTTPS 压缩有 CRIME/BREACH 类风险面,交给反向代理按需启用
builder.Services.AddResponseCompression(o => o.EnableForHttps = false);

// 审查 N-30(2026-09-09):上下文池化——XsBigDataDbContext 构造仅收 DbContextOptions,满足池化条件;
// 每请求省一次上下文构建(模型已编译,池化主要省 DI/状态初始化)
builder.Services.AddDbContextPool<XsBigDataDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("Default"))
        .UseSnakeCaseNamingConvention());

// 认证与传输安全选项(安全审查原报告 1、2 条 + 补充报告 A2)
// 审查 N-13(2026-09-09):选项 Bind + ValidateDataAnnotations + ValidateOnStart——
// 配错(如 Login:MaxFailedAttempts=0 即"永不锁定"、负的回查间隔)直接启动失败,不再静默带病运行
builder.Services.AddOptions<AuthOptions>()
    .Bind(builder.Configuration.GetSection(AuthOptions.SectionName))
    .ValidateDataAnnotations()
    .Validate(o => o.Login.MaxFailedAttempts >= 1, "Authentication:Login:MaxFailedAttempts 必须 ≥ 1(0 = 永不锁定)")
    .ValidateOnStart();
var authOptions = builder.Configuration.GetSection(AuthOptions.SectionName).Get<AuthOptions>() ?? new AuthOptions();

// 审查 M-3:AllowedHosts 为 * 时 HostFiltering 不设防(Host 头攻击面:缓存投毒、链接构造)。
// 生产环境禁止以 * 运行:直接启动失败,由运维写入实际访问主机名/IP 清单;本地开发(Development)不受影响;
// 契约生成模式(构建期工具拉起,环境恒非 Development)不对外服务,一并豁免
if (!isContractGen && !builder.Environment.IsDevelopment() && builder.Configuration["AllowedHosts"] is null or "*")
{
    throw new InvalidOperationException(
        "AllowedHosts 未显式配置:请在 appsettings.json 写入实际访问主机名/IP 清单(分号分隔,如 \"localhost;127.0.0.1;192.168.1.10\")");
}

// 反向代理后:不采纳 X-Forwarded-* 的话 Request.Scheme 恒为 http,
// 既会让 HTTPS 跳转死循环,也会让审计拿不到真实客户端 IP(补充报告 B5)
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    // S-6:默认只信任本机回环代理。生产存在独立 Nginx/多跳代理时,必须在配置里显式声明信任范围
    // (Forwarded:KnownProxies = 代理 IP 列表;Forwarded:KnownNetworks = CIDR 列表),
    // 否则转发头被忽略 → 审计 IP 全是代理 IP、IP 维度限流退化;配置写错直接启动失败(fail fast),不带病运行。
    // 契约生成模式(构建期工具拉起,环境恒非 Development)不对外服务,校验一并豁免
    if (isContractGen) return;

    foreach (var proxy in builder.Configuration.GetSection("Forwarded:KnownProxies").GetChildren())
    {
        if (!System.Net.IPAddress.TryParse(proxy.Value, out var ip))
        {
            throw new InvalidOperationException($"Forwarded:KnownProxies 含无效 IP:{proxy.Path} = {proxy.Value}");
        }

        o.KnownProxies.Add(ip);
    }

    foreach (var network in builder.Configuration.GetSection("Forwarded:KnownNetworks").GetChildren())
    {
        // .NET 10:ForwardedHeadersOptions.KnownIPNetworks + System.Net.IPNetwork(旧 KnownNetworks/HttpOverrides.IPNetwork 已过时)
        if (!System.Net.IPNetwork.TryParse(network.Value, out var net))
        {
            throw new InvalidOperationException($"Forwarded:KnownNetworks 含无效 CIDR:{network.Path} = {network.Value}");
        }

        o.KnownIPNetworks.Add(net);
    }
});

// 安全审查 M-4(2026-09-10):反代部署漏配信任范围时转发头被忽略,PortalRateLimiter 等
// 以 RemoteIpAddress 为分区键的限流全落代理 IP——退化为全站一个桶(单攻击者即可打满
// portal-auth 让全门户 429),审计 ClientIp 同样失真。与 AllowedHosts 同款 fail-closed:
// 生产必须显式声明信任范围(本机回环代理已被框架默认信任,显式写出即可通过),或声明
// Forwarded:AllowNoProxy=true 确认直连部署,不允许静默漏配;契约生成模式一并豁免
if (!isContractGen && !builder.Environment.IsDevelopment()
    && !builder.Configuration.GetValue("Forwarded:AllowNoProxy", false)
    && !builder.Configuration.GetSection("Forwarded:KnownProxies").GetChildren().Any()
    && !builder.Configuration.GetSection("Forwarded:KnownNetworks").GetChildren().Any())
{
    throw new InvalidOperationException(
        "Forwarded:KnownProxies/KnownNetworks 均未配置:反代部署下限流与审计将退化为全站一个桶。"
        + "请在 appsettings.Production.json 声明代理 IP/CIDR 列表(本机 Nginx 填 127.0.0.1);"
        + "确为无代理直连部署则置 Forwarded:AllowNoProxy=true。");
}

// 审查 S-2:DataProtection 密钥持久化——Cookie 认证票据与 DVR 凭据加密(DvrEndpoints)都依赖密钥环,
// 默认落点在重启/换服务账户/容器部署时会轮换,导致全员会话失效、DVR 密码永久不可解。
// 与 migrator 侧同口径:存公共数据目录(ProgramData 全机可读、服务账户可写),应用名显式固定防路径漂移
var dataProtectionBuilder = builder.Services.AddDataProtection()
    .SetApplicationName("XsBigData.Api")
    .PersistKeysToFileSystem(new DirectoryInfo(Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
        "XsBigData.Api", "DataProtection-Keys")));
// 审查 XS-NET-08:自定义持久化位置后框架不再自动加密密钥文件;Windows 单机部署用 DPAPI
// 做静态加密(仅本机可解),配合目录 ACL 只授权服务账号——密钥文件丢失即 Cookie/第三方凭据全部不可解,须纳入备份
if (OperatingSystem.IsWindows())
{
    dataProtectionBuilder.ProtectKeysWithDpapi();
}
else
{
    // 审查 XS-SEC-08:Linux/容器部署下密钥环默认明文,保护 DVR/农机/农联网密码与两套认证票据。
    // 配置 XsBigData:DataProtection:CertificatePath(+ 可选 Password)即用证书静态加密;
    // 未配置时启动期告警,要求部署清单把密钥目录挂载为受限卷并纳入该风险的书面接受
    var certPath = builder.Configuration["XsBigData:DataProtection:CertificatePath"];
    if (!string.IsNullOrWhiteSpace(certPath))
    {
        var cert = System.Security.Cryptography.X509Certificates.X509CertificateLoader.LoadPkcs12FromFile(
            certPath, builder.Configuration["XsBigData:DataProtection:CertificatePassword"]);
        dataProtectionBuilder.ProtectKeysWithCertificate(cert);
    }
}
// 非证书加密路径的明文密钥风险,等 Host 构建完再告警(构建前拿不到 ILoggerFactory)
var plaintextKeyWarningDir = !OperatingSystem.IsWindows()
    && string.IsNullOrWhiteSpace(builder.Configuration["XsBigData:DataProtection:CertificatePath"])
        ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "XsBigData.Api", "DataProtection-Keys")
        : null;

// 安全审查 S2(2026-09-12):生产环境以 postgres 超管运行时启动告警。本地开发允许
// trust/peer 免密(常以 postgres 账号),故不 fail-fast;生产部署必须注入专用低权业务账号
var isSuperuserConnectionString = builder.Configuration.GetConnectionString("Default") is { } cs
    && cs.Split(';', StringSplitOptions.RemoveEmptyEntries).Any(p =>
        p.Trim().StartsWith("Username=postgres", StringComparison.OrdinalIgnoreCase)
        || p.Trim().StartsWith("User Id=postgres", StringComparison.OrdinalIgnoreCase));

// 认证:标准 Cookie 方案;API 请求未认证/未授权一律回 JSON 状态码而非重定向
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(o =>
    {
        o.Cookie.Name = "XS.Auth";
        o.Cookie.HttpOnly = true;
        // 审查 L-2:SameSite=Lax 是 /alert-hub negotiate 豁免 CSRF 校验的安全前提——
        // 跨站 POST 不携带 Lax cookie。若改为 None,必须同步给 negotiate 加防伪令牌校验,豁免才会继续成立
        o.Cookie.SameSite = SameSiteMode.Lax;
        // 原报告第 2 条:非 Development 强制 Secure,避免 Cookie 在 HTTP 下裸传或被降级
        o.Cookie.SecurePolicy = authOptions.ResolveSecurePolicy(builder.Environment.IsDevelopment());
        o.ExpireTimeSpan = TimeSpan.FromHours(8);
        o.SlidingExpiration = true;
        o.Events.OnRedirectToLogin = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
        o.Events.OnRedirectToAccessDenied = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };
        // 安全审查补充报告 A2 / 原报告第 3 条:定期回查,让停用/改密/收权真正生效
        o.Events.OnValidatePrincipal = SessionValidator.ValidateAsync;
    })
    // 门户第二认证方案(方案 §4.2):XS.Portal.Auth 与管理端 XS.Auth 同进程并存,
    // Claim 带门户用户 id/level,账号与管理端 users 表彻底分家。
    // spike 结论(2026-09-08):防伪令牌单实例即可支撑双 scheme——门户部署在独立域名(D3)后
    // cookie 按 host 隔离,令牌对互不干扰;开发期门户用 127.0.0.1:5174、管理端用 localhost:5173
    // (host-only cookie 按 host 隔离,端口不隔离),门户写接口的令牌由 GET /api/portal/auth/state 签发。
    .AddCookie(PortalAuth.SchemeName, o =>
    {
        o.Cookie.Name = "XS.Portal.Auth";
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Lax;
        o.Cookie.SecurePolicy = authOptions.ResolveSecurePolicy(builder.Environment.IsDevelopment());
        // 公众用户低频使用,放宽到 7 天滑动(管理端 8 小时);回查上限见 PortalSessionValidator
        o.ExpireTimeSpan = TimeSpan.FromDays(7);
        o.SlidingExpiration = true;
        o.Events.OnRedirectToLogin = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
        o.Events.OnRedirectToAccessDenied = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };
        // 门户会话回查:拒审/停用即时踢出,对齐管理端 SessionValidator 口径
        o.Events.OnValidatePrincipal = PortalSessionValidator.ValidateAsync;
    });
// 特性利用审查 H-1(2026-09-10):此前只有 MapOpenApi() 而 AddOpenApi() 全仓 0 命中——
// /openapi/v1.json 恒 404 死端点。注册文档生成(Development 专用,生产不受影响;契约生成模式
// 必须注册——构建期/手工产文档都从它解析文档服务);端点级 Produces<T>/WithSummary 元数据
// 按审查建议渐进补齐,此处先让文档骨架生效
if (builder.Environment.IsDevelopment() || isContractGen)
{
    builder.Services.AddOpenApi("v1", o =>
    {
        o.AddDocumentTransformer((doc, ctx, ct) =>
        {
            doc.Info.Title = "XsBigData API";
            return Task.CompletedTask;
        });
    });
}

// 安全审查 S1(2026-09-12):全局兜底策略——默认拒绝。端点保护不再完全依赖逐个显式挂载,
// 新增端点忘写 RequirePermission 时回落为"需登录"而非匿名可达;确需匿名的端点
// (auth 匿名组、/api/health、静态资产与 SPA fallback、/api 404 兜底、Development OpenApi)
// 必须显式 .AllowAnonymous(),可被端点元数据扫描测试逐一核对
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build())
    .MapPermissionPolicies()
    // 门户登录用户策略:门户公开读接口 2026-09-09 起统一要求登录(前端门禁的后端兜底)
    .AddPolicy(PortalAuth.UserPolicy, p =>
    {
        p.RequireAuthenticatedUser();
        p.AddAuthenticationSchemes(PortalAuth.SchemeName);
    });

// CSRF 防护(安全审查 HIGH 第 2 条):Cookie 会话 + 写操作无 token 校验。
// 前端 fetch 回读 XSRF-TOKEN cookie 放入 X-XSRF-TOKEN 头;跨站攻击者读不到该 cookie,伪造即失败
builder.Services.AddAntiforgery(o =>
{
    o.Cookie.Name = "XSRF-TOKEN";
    o.Cookie.HttpOnly = false; // 需前端 JS 读取后随请求头回传
    o.Cookie.SameSite = SameSiteMode.Strict;
    // 审查 XS-SEC-05:与认证 Cookie 同口径按环境解析,生产环境 HTTPS-only(authOptions 见顶部绑定)
    o.Cookie.SecurePolicy = authOptions.ResolveSecurePolicy(builder.Environment.IsDevelopment());
    o.HeaderName = "X-XSRF-TOKEN";
});

builder.Services.AddScoped<AuditService>();
// 门户匿名读限流(按 IP 固定窗口,Features/Portal/PortalRateLimiter)
builder.Services.AddPortalRateLimiter(builder.Configuration);
// 安全审查 S4:管理端写入/重负载限流(Infrastructure/AdminRateLimiter)
builder.Services.AddAdminRateLimiter();
// 安全审查(2026-09-28):/api/auth/setup(-state) 永久匿名暴露,独立收紧档 5 次/分/IP;
// 分区键经 RemoteIpKeys 归一化(IPv6 按 /64 前缀分桶),策略挂在 AuthEndpoints 两枚端点上。
// auth-login(2026-09-28 攻击面审查 B8):登录/验证码宽松档 30 次/分/IP——登录端点此前无
// 独立请求速率档,锁定中的请求每次仍打锁定表查询,海量 IP 即构成低成本 DB 负载放大。
// permit 可经 RateLimiting:AuthLoginPermitLimit 覆盖(默认 30,prod 不变):NAT 大出口误伤
// 与集成测试对 TestServer 同 IP 高密度打点均走配置调档,口径同 PortalRateLimiter
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy(AuthEndpoints.SetupRateLimitPolicyName, ctx => RateLimitPartition.GetFixedWindowLimiter(
        RemoteIpKeys.PartitionKey(ctx.Connection.RemoteIpAddress),
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 5,
            Window = TimeSpan.FromMinutes(1),
        }));
    o.AddPolicy(AuthEndpoints.LoginRateLimitPolicyName, ctx => RateLimitPartition.GetFixedWindowLimiter(
        RemoteIpKeys.PartitionKey(ctx.Connection.RemoteIpAddress),
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = builder.Configuration.GetValue("RateLimiting:AuthLoginPermitLimit", 30),
            Window = TimeSpan.FromMinutes(1),
        }));
});
// 门户统计汇总的 5 分钟内存缓存(D9;SummaryAsync 注入 IMemoryCache)
builder.Services.AddMemoryCache();
// 审计自动捕获来源 IP 需要 HttpContextAccessor(补充报告 B5)
builder.Services.AddHttpContextAccessor();
// 按基地数据范围:每请求惰性解析一次(DataScopeContext),业务端点查询前 Apply
builder.Services.AddScoped<DataScopeContext>();
// 登录失败锁定:S-11 计数落 PG 共享表(auth_login_throttle),多实例部署下限流仍成立
builder.Services.AddScoped<LoginAttemptGuard>();
// 两步验证(TOTP,批次 2):票据/绑定会话/防重放标记在 IMemoryCache(单实例前提,重启即清),
// seed 经 Data Protection 独立用途串密文落库;scoped(与端点共用同请求 DbContext)
builder.Services.AddScoped<TwoFactorService>();
// 幂等键仲裁(R6):创建类 POST 的 Idempotency-Key 按(用户, 路由, 键)唯一索引仲裁
builder.Services.AddScoped<IdempotencyService>();
// ALTCHA 人机验证(2026-10-04 替代图形验证码;管理端登录与门户注册/登录共用):
// HMAC secret 可经 Altcha:HmacKey 注入(多实例部署须显式固定),缺省进程内随机——
// 单实例语义,重启只会让未提交的旧挑战失效(挑战 TTL 10 分钟,无状态签发无迁移负担)
builder.Services.AddSingleton(new AltchaGuard(
    builder.Configuration["Altcha:HmacKey"] is { Length: > 0 } hmacKey
        ? hmacKey
        : System.Security.Cryptography.RandomNumberGenerator.GetHexString(64)));
// 补充报告 B2:全局异常兜底(见 GlobalExceptionHandler)
builder.Services.AddProblemDetails();
builder.Services.AddSingleton<IExceptionHandler, GlobalExceptionHandler>();

// 审查 N-15:/api/health 真实化——探数据库连通性(PG 挂了应用再"活着"也应报 503)
builder.Services.AddHealthChecks()
    .AddCheck<DatabaseHealthCheck>("database", tags: ["ready"]);

// 后台任务:分区维护(sensor_readings/alert_events 月分区预建与归档)+ 告警评估调度
builder.Services.Configure<PartitioningOptions>(builder.Configuration.GetSection(PartitioningOptions.SectionName));
builder.Services.Configure<AlertingOptions>(builder.Configuration.GetSection(AlertingOptions.SectionName));

// 审查 XS-NET-05:后台服务 Options 启动期校验(ValidateOnStart)——无效间隔/窗口在启动即失败,
// 不再等 PeriodicTimer 构造抛异常把 Host 带崩或产生错误查询
builder.Services.AddOptions<AlertingOptions>()
    .Bind(builder.Configuration.GetSection(AlertingOptions.SectionName))
    .Validate(o => o.EvaluateIntervalMinutes > 0 && o.RecentWindowMinutes > 0 && o.QuietPeriodMinutes > 0,
        "Alerting:EvaluateIntervalMinutes/RecentWindowMinutes/QuietPeriodMinutes 必须为正数")
    .Validate(o => o.Sms.TimeoutSeconds > 0, "Alerting:Sms:TimeoutSeconds 必须为正数")
    // 审查 2026-09-08 D-5:启用短信却漏配网关/接收人时,此前启动正常、通知静默失败
    .Validate(o => !o.Sms.Enabled
        || (!string.IsNullOrWhiteSpace(o.Sms.GatewayUrl) && o.Sms.Recipients.Count > 0),
        "Alerting:Sms 启用时必须配置 GatewayUrl 与 Recipients")
    .ValidateOnStart();
builder.Services.AddOptions<PartitioningOptions>()
    .Bind(builder.Configuration.GetSection(PartitioningOptions.SectionName))
    .Validate(o => !o.Enabled
        || (o.CheckIntervalMinutes > 0
            && o.CreateAheadMonths is >= 0 and <= 24
            && o.Tables.All(t => t.RetainMonths is -1 or >= 0)),
        "Partitioning:CheckIntervalMinutes 必须为正数,CreateAheadMonths 限 0-24,RetainMonths 只能为 -1 或非负")
    .ValidateOnStart();
builder.Services.AddHttpClient(SmsHttpNotifier.HttpClientName);
// 审查 S-1:代理客户端禁用自动重定向——重定向后的目标主机不受白名单校验,可被用于 SSRF
// (如 302 跳到云元数据 169.254.169.254 或内网地址后原样回传响应体);
// 3xx 在 ProxyAsync 中直接回 502,不做任何跟随
builder.Services.AddHttpClient(ExternalServices.ProxyHttpClientName)
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
    {
        AllowAutoRedirect = false,
    })
    // 特性利用审查 S-3'(2026-09-10):统一外部调用韧性——此前 8 处手写 CTS 超时只有"被动等死",
    // 无重试/退避/熔断,上游瞬时抖动直接打穿到大屏。约束:
    //  - 重试只针对网络层失败(连接异常/超时),不重试 HTTP 状态码——上游 POST(登录取 token/
    //    数据查询)可能已在服务端生效再返回 5xx,状态码重试会放大写副作用;
    //  - 总超时 15s 与各调用点手写 CTS(10-15s)取小者,行为兼容;
    //  - 短信渠道 SmsHttpNotifier 独立 client 刻意不加本 handler(重复短信风险大于单条丢失)。
    .AddStandardResilienceHandler(o =>
    {
        o.Retry.ShouldHandle = args => ValueTask.FromResult(
            args.Outcome.Result is null
            && args.Outcome.Exception is HttpRequestException or TimeoutException);
        o.Retry.MaxRetryAttempts = 2;
        o.Retry.BackoffType = Polly.DelayBackoffType.Exponential;
        o.Retry.UseJitter = true;
        o.Retry.Delay = TimeSpan.FromMilliseconds(500);
        o.AttemptTimeout.Timeout = TimeSpan.FromSeconds(10);
        o.TotalRequestTimeout.Timeout = TimeSpan.FromSeconds(15);
        o.CircuitBreaker.FailureRatio = 0.8;
        o.CircuitBreaker.SamplingDuration = TimeSpan.FromSeconds(30);
        o.CircuitBreaker.MinimumThroughput = 10;
        o.CircuitBreaker.BreakDuration = TimeSpan.FromSeconds(10);
    });
// 无人农机平台(联适 UM)令牌服务:代登 + 缓存(单飞),供大屏"无人农机"tab 取嵌入地址
builder.Services.AddSingleton<MachineryTokenService>();
// 农联网平台登录令牌(设备信息大屏第三方代理)
builder.Services.AddSingleton<NonglianwangTokenService>();
builder.Services.AddScoped<IAlertNotifier, SmsHttpNotifier>();
builder.Services.AddScoped<AlertEvaluationService>();
// 安全审查 H-5(2026-09-10):门户文章读出口消毒(白名单收敛 + scheme 只留 http/https)
builder.Services.AddSingleton<PortalHtmlSanitizer>();
// 技术债清单 3.5(A-16 剩余):时间源接口化——后台服务经注入的 TimeProvider 取北京墙钟,
// 测试可注入固定时钟(静态 BeijingClock.Now 口径保持不变,底层同一时间源)
builder.Services.AddSingleton<TimeProvider>(XsBigData.Api.Infrastructure.BeijingTimeProvider.Instance);
// 后台服务在契约生成模式一律不注册:宿主从不 Start(进程内产文档即退出),注册本身虽无副作用,
// 但"契约模式下后台服务宿主不存在"必须显式成立而非靠"恰好没启动"承载
if (!isContractGen)
{
    builder.Services.AddHostedService<PartitionMaintenanceService>();
    builder.Services.AddHostedService<AlertEvaluationBackgroundService>();
    // 会话吊销对常驻 WebSocket 生效:建连后无 HTTP 请求,Cookie 回查覆盖不到
    builder.Services.AddHostedService<AlertConnectionGuard>();
    // 幂等键去重表的过期清理(R6;表可重建,清理失败无害)
    builder.Services.AddHostedService<IdempotencyCleanupService>();
}

// SignalR:告警实时推送;JSON 协议枚举转字符串,与 REST 的 JsonStringEnumConverter 口径一致
builder.Services.AddSignalR()
    .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter()));

// .NET 10 内置 Minimal API 验证(record + DataAnnotations 自动 400);枚举以字符串输出(前端可读)
builder.Services.AddValidation();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter()));

builder.Services.AddOptions<SecurityHeadersOptions>()
    .Bind(builder.Configuration.GetSection(SecurityHeadersOptions.SectionName))
    .ValidateDataAnnotations()
    .ValidateOnStart();

var app = builder.Build();
if (plaintextKeyWarningDir is { } keyDir)
{
    app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("DataProtection").LogWarning(
        "非 Windows 平台且未配置 XsBigData:DataProtection:CertificatePath,DataProtection 密钥为明文存储;"
        + "必须把 {Dir} 挂载为受限卷(仅服务账号可读)并纳入备份,或改用证书静态加密", keyDir);
}
// 安全审查 S2:生产环境运行期账号降权留痕告警(与 AllowedHosts 同类检查,但本地开发
// 常以 Production profile 连 trust/peer 的 postgres,故告警而非启动失败)
if (!app.Environment.IsDevelopment() && isSuperuserConnectionString)
{
    app.Logger.LogWarning(
        "当前连接串使用 postgres 超级用户:生产环境必须改用专用低权业务账号"
        + "(仅 DML + pg_advisory_lock,通过 ConnectionStrings__Default 注入),"
        + "迁移以独立高权账号脱机执行并设 Database:AutoMigrate=false(README 生产检查清单 S2 项)");
}

// 审查 S-3 彻底修(三层防御):
// 1) launchSettings.json 默认 profile 已改 Production——生产误用 dotnet run 不再自动进 Development;
// 2) Security:EnforceProductionEnvironment=true(README 生产清单强制项)+ 检测到 Development → 启动即崩;
// 3) 发布产物直接运行 exe 本就默认 Production。
// 此处打印当前环境留痕,便于运维在启动日志里一眼确认。
app.Logger.LogInformation("当前运行环境:{Environment};监听生产流量时必须为 Production",
    app.Environment.EnvironmentName);
// 审查 2026-09-08 A-16:业务时间戳统一走 BeijingClock(由 UTC 换算的北京时间,与宿主时区解耦)——
// 宿主 TZ 变化不再影响库内时间语义;打印换算结果留痕,便于运维核对
app.Logger.LogInformation("宿主时区 {HostTimeZone};业务时钟(北京时间)当前 {BeijingNow:yyyy-MM-dd HH:mm:ss}",
    TimeZoneInfo.Local.Id, XsBigData.Api.Infrastructure.BeijingClock.Now);
var securityOptions = builder.Configuration.GetSection(SecurityHeadersOptions.SectionName)
    .Get<SecurityHeadersOptions>() ?? new SecurityHeadersOptions();
if (app.Environment.IsDevelopment())
{
    if (securityOptions.EnforceProductionEnvironment)
    {
        throw new InvalidOperationException(
            "S-3 防呆触发:配置已声明 Security:EnforceProductionEnvironment=true(生产部署),"
            + "但进程环境是 Development——DeveloperExceptionPage 会向任意请求者回传完整堆栈与 SQL。"
            + "请清除 ASPNETCORE_ENVIRONMENT 或改为 Production 后重启;本地开发请勿设置该开关。");
    }

    app.Logger.LogWarning("正处于 Development 环境:异常堆栈与 SQL 将原样回传,切勿对生产流量开放!");
}

// 传输安全(原报告第 1 条):转发头 → HSTS → HTTPS 跳转,必须在静态文件与认证之前
app.UseForwardedHeaders();

// 原报告第 8 条:nosniff / frame-ancestors / Referrer-Policy / CSP(需在最前,让 index.html 一并带上)
app.UseSecurityHeaders();


// 补充报告 B2:全局异常兜底。Production 下未捕获异常统一回 ProblemDetails 而非裸 500;
// Development 仍由 WebApplication 自动挂的 DeveloperExceptionPage 优先接管,便于本地排障
app.UseExceptionHandler();

if (authOptions.ShouldUseHsts(app.Environment.IsDevelopment()))
{
    app.UseHsts();
}

if (authOptions.ShouldRequireHttps(app.Environment.IsDevelopment()))
{
    app.UseHttpsRedirection();
}

// 前端静态托管 + SPA fallback(非 /api 路径回退 index.html)。
// 特性利用审查 S-1(2026-09-10):改"MapStaticAssets 为主 + 物理文件中间件兜运行时目录"的混合托管——
//  - 构建期资产(SPA 指纹产物/favicon/index.html)走 MapStaticAssets:构建期 brotli/gzip 预压缩
//    (AddResponseCompression 在 HTTPS 下刻意关闭,BREACH 防护——大包明文传输的缺口由预压缩补上)
//    + 内容指纹 ETag/304;
//  - portal-files(门户上传,上传时才创建,不在构建清单)与 docs 下载头(M-14)继续走物理中间件;
//  - farmland-images 由产业大屏端点 Results.File 伺服,本就不经静态中间件。
// UseDefaultFiles 保留:静态资产端点只注册 "/index.html",根路径 "/" 靠它重写命中。
app.UseDefaultFiles();
app.UseResponseCompression();
// 审查 XS-SEC-02:申报/验收文档(docs)不再是匿名静态资源,在静态中间件前经访问门鉴权
// (门户会话或具审核权限的管理端会话);图片仍走 GUID 能力 URL(低敏、量大)
app.UsePortalDocsAccessGate();
var portalFilesRoot = Path.Combine(
    app.Environment.WebRootPath ?? Path.Combine(app.Environment.ContentRootPath, "wwwroot"),
    "portal-files");
Directory.CreateDirectory(portalFilesRoot); // 首次部署尚无上传时预建,PhysicalFileProvider 要求目录存在
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(portalFilesRoot),
    RequestPath = "/portal-files",
    // 安全审查 M-14(2026-09-10):文档附件(申报/验收 pdf/doc/docx)强制浏览器下载而非内联打开。
    // 2026-09-28(B19):图片走 GUID 能力 URL 匿名伺服,响应标注 private——中间代理不缓存,
    // 泄漏面收在"拿到完整 URL 的调用方";图片位不得承载敏感内容的边界同步写入项目手册
    OnPrepareResponse = ctx =>
    {
        if (ctx.Context.Request.Path.StartsWithSegments("/portal-files/docs"))
        {
            ctx.Context.Response.Headers.ContentDisposition = "attachment";
        }
        else
        {
            ctx.Context.Response.Headers.CacheControl = "private, max-age=31536000";
        }
    },
});
app.UseAuthentication();
app.UseAuthorization();
// 门户匿名接口限流(端点组 RequireRateLimiting("portal-read") 依赖本中间件)
app.UseRateLimiter();

// CSRF 防护中间件:
// 1) 页面/静态资源 GET 且无 XSRF-TOKEN 时顺手签发(SPA 首载即获得 token,无需独立端点);
// 2) /api 下非安全方法(POST/PUT/DELETE/PATCH)校验 antiforgery token;
//    排除 /api/auth/login、/api/auth/setup 与 /api/auth/2fa(登录/首次设置/登录二步收码前令牌
//    尚未就绪,JSON content-type 本身已阻断跨站表单伪造,端点内显式校验 content-type 钉死豁免
//    前提;2fa/verify 为匿名端点,二步管理面 /api/auth/account/2fa/* 在登录态下照常校验不受此
//    前缀影响)与 /alert-hub(SignalR negotiate 走自己的握手,不适用表单 token 机制;
//    其豁免的安全性依赖认证 cookie 保持 SameSite=Lax/Strict——见上方 AddCookie 处,禁止改为 None)
app.Use(async (ctx, next) =>
{
    var isUnsafe = HttpMethods.IsPost(ctx.Request.Method) || HttpMethods.IsPut(ctx.Request.Method)
        || HttpMethods.IsDelete(ctx.Request.Method) || HttpMethods.IsPatch(ctx.Request.Method);
    var path = ctx.Request.Path;
    // CSRF-DEV(2026-09-11):前后端分离调试时(Vite :5173)页面 HTML 由 Vite 返回,请求不经过本
    // 中间件,下面的"HTML 导航签发"分支永不触发——前端读不到 XSRF-REQUEST,所有写操作恒 400
    // "防伪令牌缺失或无效"。放行显式引导端点:前端启动与登录成功后各调一次,以当前身份重签令牌对
    // (purpose 绑定用户名,匿名期令牌在登录后必被判 swapped)。走 /api 前缀天然复用 Vite 代理。
    var isCsrfBootstrap = HttpMethods.IsGet(ctx.Request.Method)
        && path.StartsWithSegments("/api/auth/csrf");

    if (isUnsafe && path.StartsWithSegments("/api")
        && !path.StartsWithSegments("/api/auth/login")
        && !path.StartsWithSegments("/api/auth/setup")
        && !path.StartsWithSegments("/api/auth/2fa")
        && !path.StartsWithSegments("/api/portal/auth/login")
        && !path.StartsWithSegments("/api/portal/auth/register"))
    {
        // 门户 login/register 的豁免前提与管理端相同:跨站表单发不出 application/json,
        // 且端点内显式校验 content-type(PortalAuthEndpoints,审查 L-3 同款钉死);验证码为一次性内存凭据,跨站也无法预取
        var antiforgery = ctx.RequestServices.GetRequiredService<IAntiforgery>();
        if (!await antiforgery.IsRequestValidAsync(ctx))
        {
            ctx.Response.StatusCode = StatusCodes.Status400BadRequest;
            await ctx.Response.WriteAsJsonAsync(new { message = "防伪令牌缺失或无效,请刷新页面后重试" });
            return;
        }
    }
    else if (isCsrfBootstrap
        || (HttpMethods.IsGet(ctx.Request.Method) && !path.StartsWithSegments("/api") && AcceptsHtml(ctx)))
    {
        // CSRF 修复(根因见 aspnetcore 源码 DefaultAntiforgeryTokenGenerator.TryValidateTokenSet):
        // 校验要求 header 里是 request 形态令牌(IsCookieToken=false,载荷含当前用户名),cookie 里是
        // cookie 形态(IsCookieToken=true)——前端原把 cookie 值原样放进 header,登录态下必报
        // "cookie token and request token were swapped"。此处把 GetAndStoreTokens 生成的 request token
        // 经 JS 可读的专用 cookie 下发(XSRF-REQUEST),前端从它读取后放入 X-XSRF-TOKEN 头;
        // cookie 形态令牌(XSRF-TOKEN)由 GetAndStoreTokens 内部维护(缺失时自动签发),不受影响。
        //
        // 审查 XS-PERF-10:签发门禁到 HTML 导航(Accept 头含 text/html)——原实现 SPA 首屏数十个
        // 指纹静态资产各做一次数据保护/HMAC 运算并附加 Set-Cookie,纯开销且阻碍 CDN 缓存;
        // 写请求的令牌校验不受影响(校验只认令牌对,不要求由哪个请求签发;门户 origin 由 /state 补签)
        var tokens = ctx.RequestServices.GetRequiredService<IAntiforgery>().GetAndStoreTokens(ctx);
        if (!string.IsNullOrEmpty(tokens.RequestToken))
        {
            ctx.Response.Cookies.Append("XSRF-REQUEST", tokens.RequestToken, new CookieOptions
            {
                HttpOnly = false, // 需前端 JS 读取后随请求头回传
                SameSite = SameSiteMode.Strict,
                Secure = app.Environment.IsDevelopment() ? false : true, // 审查 XS-SEC-05:对齐认证 Cookie 的环境口径
                IsEssential = true,
            });
        }

        if (isCsrfBootstrap)
        {
            // 引导端点到此为止:不落 SPA fallback 与 /api 404 兜底,固定 204 空体
            ctx.Response.StatusCode = StatusCodes.Status204NoContent;
            return;
        }
    }

    await next();
});

// 口令派生并发闸(密码方案批次 1):Argon2id 单次派生峰值占 64MiB,无界并发即 OOM 向量——
// 登录/注册/改密/初始化/关二步验密/管理员重置口令 8 条派生路径全在闸上(清单见
// PasswordDerivationGate.IsDerivationRequest),并发 4 ≈ 峰值 +256MiB;超额请求排队 5s,
// 仍未等到位子即回 429 + Retry-After。挂在幂等键闸之前:被闸挡下的请求没有进入业务,
// 不应消费幂等键(429 是"稍后重试",不是"已受理")
app.UsePasswordDerivationGate(concurrency: 4, maxInFlight: 100);

// 幂等键闸(R6):位置在 CSRF 校验/认证/授权/限流之后、端点之前——防伪不合法的请求
// 不占键,无权限的请求回 401/403 轮不到幂等键说话;按端点元数据逐个认领,
// 不带 Idempotency-Key 头的请求零开销放行
app.UseIdempotencyKey();

// 审查 XS-PERF-10:GET 是否为页面导航。SPA 资产(img/js/css/指纹文件)的 Accept 不含 text/html,跳过签发
static bool AcceptsHtml(HttpContext ctx) =>
    ctx.Request.Headers.Accept.ToString().Contains("text/html", StringComparison.OrdinalIgnoreCase);

if (app.Environment.IsDevelopment())
{
    // 特性利用审查 H-1:此前 AddOpenApi 未注册时这里恒 404;文档生成已在服务侧按 Development 注册
    app.MapOpenApi().AllowAnonymous();
}

// 审查 N-15+X-11:/api/health 真实化——探数据库连通性,Unhealthy 回 503(默认状态码映射);
// 响应套统一信封(success/message/data),前端 http 层不再把健康检查当"操作失败";
// Healthy 时 message 沿用旧 "ok" 口径,LB/探针只看状态码不受信封影响。
// 安全审查 S1/S3(2026-09-12):端点显式 AllowAnonymous(兜底策略要求匿名端点显式声明);
// checks 明细(内部依赖状态)仅回给已认证请求,匿名只回 status,不向未认证者暴露内部拓扑
app.MapHealthChecks("/api/health", new HealthCheckOptions
{
    ResponseWriter = async (ctx, report) =>
    {
        // 两分支匿名类型形状不同,按 object 装箱(未认证分支省略 checks)
        object data = ctx.User.Identity?.IsAuthenticated == true
            ? new
            {
                status = report.Status == HealthStatus.Healthy ? "ok" : report.Status.ToString(),
                checks = report.Entries.Select(e => new
                {
                    name = e.Key,
                    status = e.Value.Status.ToString().ToLowerInvariant(),
                    description = e.Value.Description,
                }),
            }
            : new
            {
                status = report.Status == HealthStatus.Healthy ? "ok" : report.Status.ToString(),
            };
        await ctx.Response.WriteAsJsonAsync(new
        {
            success = report.Status == HealthStatus.Healthy,
            message = report.Status == HealthStatus.Healthy ? "ok" : report.Status.ToString(),
            data,
        });
    },
}).AllowAnonymous();
app.MapAuthEndpoints();
app.MapUserEndpoints();
app.MapRoleEndpoints();
app.MapMenuEndpoints();
app.MapAuditEndpoints();
app.MapBaseEndpoints();
app.MapPlotEndpoints();
app.MapDeviceClassEndpoints();
app.MapDeviceModelEndpoints();
app.MapSensorEndpoints();
app.MapControlDeviceEndpoints();
app.MapCommEndpoints();
app.MapDvrEndpoints();
app.MapCameraEndpoints();
app.MapSensorReadingEndpoints();
app.MapAlertEventEndpoints();
app.MapSettingEndpoints();
app.MapMachineryEndpoints();
app.MapWeatherEndpoints();
app.MapPortalEndpoints();
app.MapPortalAuthEndpoints();
app.MapPortalSupplyEndpoints();
app.MapPortalAttachmentEndpoints();
app.MapPortalProjectEndpoints();
app.MapPortalMessageEndpoints();
app.MapPortalAdminEndpoints();
app.MapPortalAdminProjectEndpoints();
app.MapPortalAdminMessageEndpoints();
app.MapNonglianwangEndpoints();
app.MapPowerEndpoints();
app.MapCensusEntityEndpoints();
app.MapCensusSurveyEndpoints();
app.MapCensusCatalogEndpoints();
app.MapStatisticsEndpoints();
app.MapDeviceScreenEndpoints();
IndustryScreenEndpoints.Initialize(app.Environment); // 农田图目录定位(内容根/farmland-images,运维可替换)
app.MapIndustryScreenEndpoints();
// 审查 M-2 拆分:传感器历史曲线与阀门控制(查询/下发)自 IndustryScreenEndpoints 归位
app.MapSensorHistoryEndpoints();
app.MapValveControlEndpoints();
app.MapEtlGovernanceEndpoints();
app.MapQuarantineEndpoints();
app.MapDataQualityEndpoints();
app.MapHub<AlertHub>("/alert-hub").RequireAuthorization(AppPermissions.AlertEventList);

// 契约模式出口:工具拉起(--applicationName 参数)时入口会被 HostFactoryResolver 中止,
// 调 Run 只是给工具一个截走点;手工运行则进程内产文档后退出。机制详见 OpenApiContractGeneration。
// 启动期迁移 + 种子在契约模式被本分支短路——文档生成不触库
if (isContractGen)
{
    if (OpenApiContractGeneration.IsDesignTimeToolLaunch(args))
    {
        app.Run();
        return;
    }
    await OpenApiContractGeneration.WriteAsync(app);
    return;
}

// 启动期自动迁移 + 幂等种子(工作区惯例:无需手动 database update)
// 补充报告 A3:生产环境可设 Database:AutoMigrate=false,改由运维在发布窗口内脱机执行迁移,
// 运行期账号便可降为仅 DML 权限(分区维护仍需 CREATE TABLE 权限,见变更记录文档)
// A-P2-15:两支仅 applyMigrations 布尔不同,合并为一次调用
using (var scope = app.Services.CreateScope())
{
    await scope.ServiceProvider.GetRequiredService<DbSeeder>().SeedAsync(
        scope.ServiceProvider,
        builder.Configuration.GetValue("Database:AutoMigrate", true));
}

// 补充报告 C8:未知 API 路径回 404,而非落进 SPA fallback 回 index.html(200)——
// 后者会掩盖前端调错的接口路径,也让扫描器误以为所有 /api 路径都存在。
// 安全审查 S1:显式 AllowAnonymous 保持 404 语义(未被兜底策略改写为 401)
app.Map("/api/{**_}", () => Results.NotFound(new { message = "接口不存在" })).AllowAnonymous();

// 构建期静态资产端点(S-1):见上方"混合托管"说明。
// 安全审查 S1:静态资产显式豁免兜底授权——登录页本身依赖这些 js/css,不能要求先登录
app.MapStaticAssets().AllowAnonymous();
// SPA fallback(审查 S-1:报告建议的 .WithStaticAssets() 挂 fallback 在 .NET 10 仅支持
// RazorComponentsEndpointConventionBuilder,不存在该重载——保持普通 fallback,
// 预压缩/指纹 ETag 收益已由上方资产端点覆盖,fallback 只兜 SPA 客户端路由)
app.MapFallbackToFile("index.html").AllowAnonymous();

app.Run();

// 审查 M-6:显式声明入口类型供 WebApplicationFactory<Program> 引用(Host 启动冒烟测试,
// 让 C-1 类"能编译、能过单测、但启动即崩"的回归在测试阶段暴露)
public partial class Program { }
