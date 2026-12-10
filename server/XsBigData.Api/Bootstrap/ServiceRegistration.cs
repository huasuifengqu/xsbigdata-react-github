using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using System.Security.Cryptography.X509Certificates;
using System.Threading.RateLimiting;
using XsBigData.Api.Features.Alerts;
using XsBigData.Api.Features.Auth;
using XsBigData.Api.Features.DeviceInfo;
using XsBigData.Api.Features.EtlGovernance;
using XsBigData.Api.Features.Portal;
using XsBigData.Api.Features.Settings;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Alerting;
using XsBigData.Api.Infrastructure.Data;
using XsBigData.Api.Infrastructure.Partitioning;

namespace XsBigData.Api.Bootstrap;

/// <summary>
/// 装配期 DI 服务注册(审查修复 2026-10-07 Q-7/A-2 自 Program.cs 抽离;纯搬移,注册顺序未动)。
/// Program.cs 只留运行段编排(中间件管线顺序 + 端点挂载 + 启动期迁移种子)。
/// </summary>
public static class ServiceRegistration
{
    /// <summary>
    /// 注册全部应用服务并解析装配期中间结果。
    /// 返回 <see cref="ServiceRegistrationContext"/>:契约模式开关、认证选项、两处启动告警所需数据——
    /// 这些值在 builder 阶段解析、运行段(Program.cs)仍要消费,收拢成一个记录避免一串 out 参数。
    /// </summary>
    public static ServiceRegistrationContext AddXsBigDataServices(this WebApplicationBuilder builder)
    {
        // 契约生成模式(构建期文档生成 / 手工产文档):环境变量 XS_CONTRACT_GEN=1(进默认配置源,
        // 读配置一处两用)。dotnet-getdocument 会在构建进程里完整执行 Program.cs,而本应用有迁移/
        // 种子/后台服务/监听——该模式下全部短路,只装配到"文档管线可解析"为止;
        // MSBuild 侧防呆在 XsBigData.Api.csproj 的 _XsOpenApiContractGenGuard,机制细节见 OpenApiContractGeneration
        var isContractGen = builder.Configuration["XS_CONTRACT_GEN"] == "1";
        if (isContractGen)
        {
            Console.WriteLine("契约生成模式:迁移/种子、后台服务与监听均已短路");
        }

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
        {
            builder.WebHost.UseUrls("http://127.0.0.1:0");
        }

        builder.Services.AddSingleton<DbSeeder>();
        // 审查 N-27(2026-09-09):响应压缩——大屏端点返回上万点 JSON、门户/SPA 静态资源收益明显;
        // EnableForHttps=false:HTTPS 压缩有 CRIME/BREACH 类风险面,交给反向代理按需启用
        builder.Services.AddResponseCompression(o => o.EnableForHttps = false);

        // 数据访问:EF Core 10 + Npgsql(scoped,每请求一上下文),全库 snake_case 命名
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
        // 契约生成模式(构建期工具拉起,环境恒非 Development)不对外服务,一并豁免。
        // 安全审查 L-1(2026-10-07):防呆自 null/* 扩为含"生产模板中文占位符"——主机名/IP 的
        // 合法面就是 ASCII,含非 ASCII 字符即视为照抄模板占位符(能过校验却拒答所有真实 Host,
        // 自造不可用)。判定收敛在 EnsureAllowedHostsUsable 一处(internal 供测试直读,同 AltchaGuard 先例)
        EnsureAllowedHostsUsable(builder.Configuration["AllowedHosts"], isContractGen, builder.Environment.IsDevelopment());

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
        var keyDirectory = builder.Configuration["XsBigData:DataProtection:KeyDirectory"];
        var keyPath = string.IsNullOrWhiteSpace(keyDirectory)
            ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                "XsBigData.Api", "DataProtection-Keys")
            : Path.GetFullPath(keyDirectory, builder.Environment.ContentRootPath);
        var dataProtectionBuilder = builder.Services.AddDataProtection()
            .SetApplicationName("XsBigData.Api")
            .PersistKeysToFileSystem(new DirectoryInfo(keyPath));
        // 显式证书优先，便于跨宿主恢复。Windows 未配置证书时仍使用本机 DPAPI。
        var certPath = builder.Configuration["XsBigData:DataProtection:CertificatePath"];
        if (!string.IsNullOrWhiteSpace(certPath))
        {
            var cert = LoadDataProtectionCertificate(certPath, builder.Environment.ContentRootPath,
                builder.Configuration["XsBigData:DataProtection:CertificatePassword"]);
            dataProtectionBuilder.ProtectKeysWithCertificate(cert);
        }
        else if (OperatingSystem.IsWindows())
        {
            dataProtectionBuilder.ProtectKeysWithDpapi();
        }
        // 非证书加密路径的明文密钥风险,等 Host 构建完再告警(构建前拿不到 ILoggerFactory)
        var plaintextKeyWarningDir = !OperatingSystem.IsWindows() && string.IsNullOrWhiteSpace(certPath)
            ? keyPath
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
        // 前端 fetch 回读 XSRF-TOKEN cookie 放入 X-XSRF-TOKEN 头;跨站攻击者读不到该 cookie,伪造即失败。
        // 管线侧校验/签发段见 Infrastructure/CsrfMiddleware.cs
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
        builder.Services.AddSingleton(new PartitionRequestKey(
            ResolvePartitionApiKey(builder.Configuration["Etl:PartitionApiKey"])));
        var partitionPermitLimit = builder.Configuration.GetValue("RateLimiting:PartitionEnsurePermitLimit", 60);
        if (partitionPermitLimit <= 0)
            throw new InvalidOperationException("RateLimiting:PartitionEnsurePermitLimit 必须为正整数。");

        builder.Services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            // 限流 429 补统一文案与 Retry-After(RateLimitRejection):AddRateLimiter 多次调用
            // 合并同一 RateLimiterOptions,此处设置对全站策略生效;下方门户/管理端档再设同款
            o.OnRejected = RateLimitRejection.OnRejectedAsync;
            o.AddPolicy(PartitionRequestEndpoints.RateLimitPolicyName, ctx => RateLimitPartition.GetFixedWindowLimiter(
                RemoteIpKeys.PartitionKey(ctx.Connection.RemoteIpAddress),
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = partitionPermitLimit,
                    Window = TimeSpan.FromMinutes(1),
                }));
            o.AddPolicy(AuthEndpoints.SetupRateLimitPolicyName, ctx => RateLimitPartition.GetFixedWindowLimiter(
                RemoteIpKeys.PartitionKey(ctx.Connection.RemoteIpAddress),
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 5,
                    Window = TimeSpan.FromMinutes(1),
                }));
            // 审查修复 2026-10-07 S-3:captcha/password-policy 与登录同挂 auth-login 档(端点元数据在
            // Features/Auth/AuthEndpoints,本批不动 Features),拆桶在注册侧完成——GET 门面
            // (ALTCHA 挑战 /api/auth/captcha、策略文案 /api/auth/password-policy、随机建议
            // /api/auth/password-policy/random)分区键加 "auth-read:" 前缀独立成桶,阈值放宽到
            // 60 次/分/IP(可经 RateLimiting:AuthReadPermitLimit 覆盖):共享 NAT 出口下的验证码
            // 轮询/文案拉取不再挤占登录的 30 次/分配额;POST(登录、2fa/verify 验码)保持原桶原阈值。
            // setup-state 不在本档(独立 setup-tight 收紧档 5 次/分/IP),无需处理
            o.AddPolicy(AuthEndpoints.LoginRateLimitPolicyName, ctx =>
            {
                var isReadFacet = HttpMethods.IsGet(ctx.Request.Method);
                var ipKey = RemoteIpKeys.PartitionKey(ctx.Connection.RemoteIpAddress);
                return RateLimitPartition.GetFixedWindowLimiter(
                    isReadFacet ? "auth-read:" + ipKey : ipKey,
                    _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = isReadFacet
                            ? builder.Configuration.GetValue("RateLimiting:AuthReadPermitLimit", 60)
                            : builder.Configuration.GetValue("RateLimiting:AuthLoginPermitLimit", 30),
                        Window = TimeSpan.FromMinutes(1),
                    });
            });
            // 审查修复 2026-10-07 S-1:认证后自助写端点(/api/auth/account/2fa/* 四枚、/api/auth/password)
            // 独立收紧档 auth-account-write,固定窗口 10 次/分/用户——验密/验码类写面,admin-write-heavy
            // 的 60 次/分对在线猜测过松(见 AdminRateLimiter.AccountWritePolicyName 注释);分区键取用户 id
            // (与 AdminRateLimiter.WriteHeavyPolicy 同款,未认证回落 IP 仅兜底),按人限不涉 NAT 同出口
            // 误伤,无需配置覆盖
            o.AddPolicy(AdminRateLimiter.AccountWritePolicyName, ctx => RateLimitPartition.GetFixedWindowLimiter(
                ctx.User.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? ctx.Connection.RemoteIpAddress?.ToString()
                    ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 10,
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
            ResolveAltchaHmacKey(builder.Configuration["Altcha:HmacKey"])));
        // 补充报告 B2:全局异常兜底(见 GlobalExceptionHandler)。
        // 文案收口(2026-10-13):自动验证 400(AddValidation 产 HttpValidationProblemDetails)经
        // ProblemDetailsService 写出,CustomizeProblemDetails 在序列化前把英文 title/errors
        // 改写为中文——机制与维护口径见 ValidationMessages;GlobalExceptionHandler 走直写不经此回调
        builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ValidationMessages.Customize);
        builder.Services.AddSingleton<IExceptionHandler, GlobalExceptionHandler>();

        // 审查 N-15:/api/health 真实化——探数据库连通性(PG 挂了应用再"活着"也应报 503)
        builder.Services.AddHealthChecks()
            .AddCheck<DatabaseHealthCheck>("database", tags: ["ready"]);

        // 后台任务:分区维护(sensor_readings/alert_events 月分区预建与归档)+ 告警评估调度
        builder.Services.Configure<PartitioningOptions>(builder.Configuration.GetSection(PartitioningOptions.SectionName));
        builder.Services.Configure<AlertingOptions>(builder.Configuration.GetSection(AlertingOptions.SectionName));
        // 门户上传对账(审查修复 2026-12-10 P2-2):默认即生效,配置节仅供按环境调阈值
        builder.Services.Configure<PortalUploadReconcileOptions>(
            builder.Configuration.GetSection(PortalUploadReconcileOptions.SectionName));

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
        // 告警通知任务派发(审查修复 2026-12-10 P2-1):评估只落任务,发送由本服务原子领取
        builder.Services.AddScoped<AlertNotificationDispatcher>();
        builder.Services.Configure<AlertNotifyOptions>(
            builder.Configuration.GetSection($"{AlertingOptions.SectionName}:Notify"));
        // 安全审查 H-5(2026-09-10):门户文章读出口消毒(白名单收敛 + scheme 只留 http/https)
        builder.Services.AddSingleton<PortalHtmlSanitizer>();
        // 技术债清单 3.5(A-16 剩余):时间源接口化——后台服务经注入的 TimeProvider 取北京墙钟,
        // 测试可注入固定时钟(静态 BeijingClock.Now 口径保持不变,底层同一时间源)
        builder.Services.AddSingleton<TimeProvider>(XsBigData.Api.Infrastructure.BeijingTimeProvider.Instance);
        // 后台服务在契约生成模式一律不注册:宿主从不 Start(进程内产文档即退出),注册本身虽无副作用,
        // 但"契约模式下后台服务宿主不存在"必须显式成立而非靠"恰好没启动"承载
        // 生产 API 仅用队列和只读检查；独立维护命令执行分区变更。
        builder.Services.AddSingleton<PartitionMaintenanceService>();
        builder.Services.AddSingleton<PartitionMaintenanceQueue>();
        if (!isContractGen)
        {
            if (!builder.Environment.IsProduction())
                builder.Services.AddHostedService(sp => sp.GetRequiredService<PartitionMaintenanceService>());
            builder.Services.AddHostedService<AlertEvaluationBackgroundService>();
            // 告警通知派发(审查修复 2026-12-10 P2-1):独立于评估周期轮询领取任务
            builder.Services.AddHostedService<AlertNotificationBackgroundService>();
            // 会话吊销对常驻 WebSocket 生效:建连后无 HTTP 请求,Cookie 回查覆盖不到
            builder.Services.AddHostedService<AlertConnectionGuard>();
            // 幂等键去重表的过期清理(R6;表可重建,清理失败无害)
            builder.Services.AddHostedService<IdempotencyCleanupService>();
            // 门户上传对账(审查修复 2026-12-10 P2-2):回收进程崩溃遗留的预留行与暂存孤儿文件
            builder.Services.AddHostedService<PortalUploadReconcileService>();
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

        return new ServiceRegistrationContext(isContractGen, authOptions, isSuperuserConnectionString, plaintextKeyWarningDir);
    }

    /// <summary>
    /// ALTCHA HMAC 主密钥解析(2026-11 评审):未配置时进程内随机生成(单实例语义,重启即换);
    /// 显式配置则要求至少 32 字符——1 字符密钥等同公开常量,验签防线可被直接枚举,
    /// 启动期即失败比"带着形同虚设的密钥上线"安全。internal 供测试直读。
    /// </summary>
    internal static string ResolveAltchaHmacKey(string? configured)
    {
        if (string.IsNullOrWhiteSpace(configured))
        {
            return System.Security.Cryptography.RandomNumberGenerator.GetHexString(64);
        }

        if (configured.Length < 32)
        {
            throw new InvalidOperationException(
                "Altcha:HmacKey 长度不足:至少 32 个字符(建议 64 位十六进制随机串);"
                + "过短的 HMAC 主密钥可被枚举,验签防线形同虚设。");
        }

        return configured;
    }

    internal static string? ResolvePartitionApiKey(string? configured)
    {
        if (string.IsNullOrWhiteSpace(configured))
            return null;
        if (configured.Length < 32)
            throw new InvalidOperationException("Etl:PartitionApiKey 必须至少 32 个字符。");
        return configured;
    }

    internal static X509Certificate2 LoadDataProtectionCertificate(string path, string contentRoot, string? password)
    {
        var resolvedPath = Path.GetFullPath(path, contentRoot);
        var certificate = X509CertificateLoader.LoadPkcs12FromFile(resolvedPath, password);
        if (certificate.HasPrivateKey)
            return certificate;

        certificate.Dispose();
        throw new InvalidOperationException(
            $"XsBigData:DataProtection:CertificatePath 配置的证书缺少私钥: {resolvedPath}");
    }

    /// <summary>
    /// AllowedHosts 生产防呆(审查 M-3 + 安全审查 L-1,2026-10-07):生产环境(非契约生成模式、
    /// 非 Development)下拒绝 null(未配置)、"*"(HostFiltering 不设防)与含非 ASCII 字符的值——
    /// 最后一种即照抄生产模板中文占位符的形态,HostFiltering 按它比对会拒答所有真实 Host,
    /// 服务"活着却全站不可访问"。命中即启动失败,提示运维换成真实主机名/IP 清单。
    /// internal 供测试直读断言(同 AltchaGuard 先例,InternalsVisibleTo 已授予测试工程)。
    /// </summary>
    internal static void EnsureAllowedHostsUsable(string? allowedHosts, bool isContractGen, bool isDevelopment)
    {
        if (isContractGen || isDevelopment)
        {
            return; // 契约生成模式不对外服务;本地开发不受生产防呆约束
        }

        if (allowedHosts is null or "*")
        {
            throw new InvalidOperationException(
                "AllowedHosts 未显式配置:请在 appsettings.json 写入实际访问主机名/IP 清单(分号分隔,如 \"localhost;127.0.0.1;192.168.1.10\")");
        }

        if (allowedHosts.Length > 0 && allowedHosts.Any(c => !char.IsAscii(c)))
        {
            throw new InvalidOperationException(
                $"AllowedHosts 仍是模板中文占位符(含非 ASCII 字符):\"{allowedHosts}\"——"
                + "该值会拒答所有真实 Host 导致站点不可访问。"
                + "请替换为实际访问主机名/IP 清单(分号分隔,仅限 ASCII 字母/数字/点/连字符)。");
        }
    }
}

/// <summary>装配期(builder 阶段)解析、运行段(Program.cs)仍需消费的中间结果。</summary>
/// <param name="IsContractGen">契约生成模式开关(XS_CONTRACT_GEN=1):运行段据此短路监听与迁移种子。</param>
/// <param name="AuthOptions">认证选项快照:运行段据此决定 HSTS/HTTPS 跳转是否挂载。</param>
/// <param name="IsSuperuserConnectionString">连接串是否 postgres 超管:运行段启动告警留痕(S2)。</param>
/// <param name="PlaintextKeyWarningDir">非 Windows 且未配证书时的密钥目录:运行段明文密钥告警(XS-SEC-08)。</param>
public sealed record ServiceRegistrationContext(
    bool IsContractGen,
    AuthOptions AuthOptions,
    bool IsSuperuserConnectionString,
    string? PlaintextKeyWarningDir);
