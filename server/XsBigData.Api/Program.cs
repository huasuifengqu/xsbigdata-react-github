using XsBigData.Api.Bootstrap;
using XsBigData.Api.Infrastructure;

var maintenanceMode = DatabaseMaintenance.ReadMode(args);
var builder = WebApplication.CreateBuilder(args);

// ============ 装配期(builder 阶段):DI 注册、配置防呆、认证/限流/文档服务 ============
// 审查修复 2026-10-07 Q-7/A-2:装配段整体抽至 Bootstrap/ServiceRegistration.cs(含契约模式
// 开关、Argon2 参数定型、配置 fail-closed 三处)、端点映射抽至 Bootstrap/EndpointMapping.cs、
// CSRF 中间件抽至 Infrastructure/CsrfMiddleware.cs(豁免清单常量化 + 测试钉死)。
// 本文件只留运行段编排:中间件管线(次序因果见各挂载点注释)、端点挂载、启动期迁移种子。
// 返回值携带装配期解析、运行段仍要消费的中间结果(契约模式开关/认证选项/两处启动告警数据)
var bootstrap = builder.AddXsBigDataServices();
var isContractGen = bootstrap.IsContractGen;

var app = builder.Build();
if (maintenanceMode is not null)
{
    if (isContractGen)
        throw new InvalidOperationException("数据库维护与契约生成不能同时执行");

    await using var maintenanceApp = app;
    await DatabaseMaintenance.RunAsync(app.Services, maintenanceMode, app.Lifetime.ApplicationStopping);
    app.Logger.LogInformation("数据库维护完成 {Mode}", maintenanceMode);
    return;
}
if (bootstrap.PlaintextKeyWarningDir is { } keyDir)
{
    app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("DataProtection").LogWarning(
        "非 Windows 平台且未配置 XsBigData:DataProtection:CertificatePath,DataProtection 密钥为明文存储;"
        + "必须把 {Dir} 挂载为受限卷(仅服务账号可读)并纳入备份,或改用证书静态加密", keyDir);
}
// 安全审查 S2:生产环境运行期账号降权留痕告警(与 AllowedHosts 同类检查,但本地开发
// 常以 Production profile 连 trust/peer 的 postgres,故告警而非启动失败)
if (!app.Environment.IsDevelopment() && bootstrap.IsSuperuserConnectionString)
{
    app.Logger.LogWarning(
        "当前连接串使用 postgres 超级用户:生产环境必须改用专用低权业务账号"
        + "(仅 DML + pg_advisory_lock,通过 ConnectionStrings__Default 注入),"
        + "请用数据库维护任务的专用账号执行迁移和分区维护");
}

// 审查 S-3 彻底修(三层防御):
// 1) launchSettings.json 默认 profile 已改 Production——生产误用 dotnet run 不再自动进 Development;
// 2) Security:EnforceProductionEnvironment=true(生产检查清单强制项,见 server/docs/多实例部署前置改造与生产检查清单.md)
//    + 检测到 Development → 启动即崩;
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

// ============ 运行段:中间件管线(顺序即语义,每步挂载点注释写明次序因果)============
// 传输安全(原报告第 1 条):转发头 → HSTS → HTTPS 跳转,必须在静态文件与认证之前
app.UseForwardedHeaders();

// 原报告第 8 条:nosniff / frame-ancestors / Referrer-Policy / CSP(需在最前,让 index.html 一并带上)
app.UseSecurityHeaders();


// 全局异常兜底。异常交给处理器且响应尚未开始时，返回带 traceId 的 ProblemDetails。
app.UseExceptionHandler();

if (bootstrap.AuthOptions.ShouldUseHsts(app.Environment.IsDevelopment()))
{
    app.UseHsts();
}

if (bootstrap.AuthOptions.ShouldRequireHttps(app.Environment.IsDevelopment()))
{
    app.UseHttpsRedirection();
}

// 前端静态托管 + SPA fallback(非 /api 路径回退 index.html)。
// 特性利用审查 S-1(2026-09-10):改"MapStaticAssets 为主 + 物理文件中间件兜运行时目录"的混合托管——
//  - 构建期资产(SPA 指纹产物/favicon/index.html)走 MapStaticAssets:构建期 brotli/gzip 预压缩
//    (AddResponseCompression 在 HTTPS 下刻意关闭,BREACH 防护——大包明文传输的缺口由预压缩补上)
//    + 内容指纹 ETag/304;
//  - portal-files(门户上传,H-2 起物理根迁出 wwwroot 至 ContentRootPath/portal-files,见 PortalFilesPath)
//    与 docs 下载头(M-14)继续走物理中间件;
//  - farmland-images 由产业大屏端点 Results.File 伺服,本就不经静态中间件。
// UseDefaultFiles 保留:静态资产端点只注册 "/index.html",根路径 "/" 靠它重写命中。
app.UseDefaultFiles();
app.UseResponseCompression();
// 审查 XS-SEC-02:申报/验收文档(docs)不再是匿名静态资源,在静态中间件前经访问门鉴权
// (有效门户会话按文件归属核对。门户认证不成功时检查管理端审核权限)。图片继续由静态中间件提供。
app.UsePortalDocsAccessGate();
// H-2(2026-10-07):门户上传根迁出 wwwroot——旧布局里它随 wwwroot 一起被发布脚本搬移删除,
// 每次发布即物理销毁用户上传材料。新根默认 ContentRootPath/portal-files(与 wwwroot 平级,
// 不进构建/发布产物),可经 XsBigData:PortalFilesRoot 覆盖;站点内 URL(/portal-files/**)不变。
// 旧目录尚有内容且新根不存在/为空时,启动即整体搬移留痕;搬移失败(文件被占用/权限不足)只告警
// 不崩,数据仍留在旧目录(暂不可经 URL 访问),运维停机手工搬移或重试启动即恢复
var portalFilesRoot = PortalFilesPath.ResolveRoot(
    builder.Configuration[PortalFilesPath.ConfigKey], app.Environment.ContentRootPath);
var legacyPortalFilesRoot = Path.Combine(
    app.Environment.WebRootPath ?? Path.Combine(app.Environment.ContentRootPath, "wwwroot"),
    "portal-files");
if (PortalFilesPath.ShouldMigrateLegacyRoot(legacyPortalFilesRoot, portalFilesRoot))
{
    try
    {
        // Directory.Move 要求目标路径不存在:判定为"新根为空目录"时先摘掉空壳再整体搬移
        if (Directory.Exists(portalFilesRoot))
        {
            Directory.Delete(portalFilesRoot, recursive: false);
        }
        Directory.Move(legacyPortalFilesRoot, portalFilesRoot);
        app.Logger.LogInformation(
            "门户上传目录已整体迁移 {LegacyRoot} → {PortalFilesRoot}(H-2:上传数据不再位于 wwwroot,发布不再影响用户数据)",
            legacyPortalFilesRoot, portalFilesRoot);
    }
    catch (Exception ex)
    {
        app.Logger.LogWarning(ex,
            "门户上传目录自动迁移失败(文件被占用或权限不足),用户数据仍留在 {LegacyRoot};请停机后手工搬移至 {PortalFilesRoot}",
            legacyPortalFilesRoot, portalFilesRoot);
    }
}
Directory.CreateDirectory(portalFilesRoot); // 首次部署尚无上传时预建,PhysicalFileProvider 要求目录存在
// 上传暂存区(P2-2):与正式根平级、不在静态伺服根内,预建免首传时再创建
Directory.CreateDirectory(PortalFilesPath.ResolveStagingRoot(portalFilesRoot));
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

// CSRF 防护中间件(审查修复 2026-10-07 A-2 提取至 Infrastructure/CsrfMiddleware.cs):
// /api 写方法校验防伪令牌 + HTML 导航/引导端点签发令牌对;豁免清单(5 前缀)常量化并由
// CsrfExemptionTests 钉死;/alert-hub negotiate 的豁免安全前提(认证 cookie SameSite=Lax)见该文件与 AddCookie 处
app.UseCsrfProtection();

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

// ============ 端点挂载(完整清单与顺序见 Bootstrap/EndpointMapping.cs)============
app.MapAllEndpoints();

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

// 生产进程以业务账号在监听前只读校验。非生产环境启动时仍自动准备。
using (var scope = app.Services.CreateScope())
{
    var ct = app.Lifetime.ApplicationStopping;
    if (app.Environment.IsProduction())
        await DatabaseMaintenance.VerifyAsync(scope.ServiceProvider, ct);
    else
        await scope.ServiceProvider.GetRequiredService<DbSeeder>().SeedAsync(
            scope.ServiceProvider, builder.Configuration.GetValue("Database:AutoMigrate", true), ct);
}

// 补充报告 C8:未知 API 路径回 404,而非落进 SPA fallback 回 index.html(200)——
// 后者会掩盖前端调错的接口路径,也让扫描器误以为所有 /api 路径都存在。
// 安全审查 S1:显式 AllowAnonymous 保持 404 语义(未被兜底策略改写为 401);
// 响应用统一信封(2026-10-13,前端 http 层错误分支按 message 字段取文案)
app.Map("/api/{**_}", () => Results.NotFound(ApiResult.Fail("接口不存在"))).AllowAnonymous();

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
