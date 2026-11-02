using XsBigData.Api.Features.Settings;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.IndustryScreen;

/// <summary>
/// 产业大屏子页·农田地块图(审查 A-4/2026-10-07 自 IndustryScreenEndpoints 纯机械拆分:
/// 路由字符串/HTTP 方法/行为/响应契约一字不改,仅挪代码):
/// farmland-config(读配置/可视化标定写 bounds)、farmland-image(产业底图文件)、farmland-blocks(田块边界 GeoJSON)。
/// 底图与边界按产业约定文件放 farmland-images 目录即生效(零代码更换);投影范围走 settings 键。
/// 注册不自立 MapGroup(主文件 MapIndustryScreenEndpoints 统一建组后经 MapRoutes 挂载,保持目录级
/// 路由清单与拆分前逐字一致);宿主初始化入口仍走 IndustryScreenEndpoints.Initialize(Program.cs 不改)。
/// </summary>
internal static class FarmlandEndpoints
{
    /// <summary>路由挂载(组与前缀由 IndustryScreenEndpoints 统一声明,标签随之继承)。</summary>
    internal static void MapRoutes(IEndpointRouteBuilder group)
    {
        group.MapGet("/farmland-config", FarmlandConfigAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<FarmlandConfigView>();
        // 可视化标定:写 bounds(管理端权限,贴图对齐用)
        group.MapPut("/farmland-config", SaveFarmlandConfigAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope<FarmlandConfigSaveResult>();
        group.MapGet("/farmland-image/{industry}", FarmlandImageAsync).RequirePermission(AppPermissions.ScreenView)
            .Produces<byte[]>(StatusCodes.Status200OK, "application/octet-stream");
        group.MapGet("/farmland-blocks/{industry}", FarmlandBlocksAsync).RequirePermission(AppPermissions.ScreenView)
            .Produces<byte[]>(StatusCodes.Status200OK, "application/geo+json");
    }

    /// <summary>
    /// 农田地块图的存放目录(内容根下,不进 wwwroot——发布/前端产物轮换不会覆盖运维替换的图片)。
    /// 管理员按产业放文件即生效:{产业}.webp/.png/.jpg(底图)、{产业}.geojson(田块边界),零代码更换。
    /// </summary>
    private static string FarmlandDir(IWebHostEnvironment env) => Path.Combine(env.ContentRootPath, "farmland-images");

    private static IWebHostEnvironment? appEnvironment;

    /// <summary>注入内容根路径(宿主构建时调用一次;宿主调用点为 IndustryScreenEndpoints.Initialize 转发)。</summary>
    internal static void Initialize(IWebHostEnvironment env) => appEnvironment = env;

    /// <summary>贴图标定的产业白名单(键 farmland.{产业}.bounds,防任意 settings 键注入)。</summary>
    private static readonly string[] FarmlandIndustryNames = ["粮油", "蔬菜", "茶果", "花卉", "水产", "种业", "中药"];

    /// <summary>判断产业是否可用于农田配置键与文件路径。</summary>
    internal static bool IsFarmlandIndustry(string? industry) =>
        industry is not null && FarmlandIndustryNames.Contains(industry);

    /// <summary>贴图标定保存请求:产业 + [swLng, swLat, neLng, neLat]。</summary>
    public sealed record FarmlandBoundsSaveRequest(string Industry, double[] Bounds);

    /// <summary>
    /// 保存贴图投影范围(可视化标定页):写 settings 键 farmland.{产业}.bounds,详情页每次读库即时生效。
    /// 校验:产业白名单;四元组数值有效且西南角 &lt; 东北角;经纬度落在合法区间。
    /// </summary>
    private static async Task<IResult> SaveFarmlandConfigAsync(
        FarmlandBoundsSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var industry = req.Industry?.Trim() ?? string.Empty;
        if (!IsFarmlandIndustry(industry))
        {
            return Results.Json(ApiResponse<object>.Fail("未知产业"), statusCode: 400);
        }

        if (req.Bounds is not { Length: 4 } b
            || !b.All(double.IsFinite)
            || b[0] >= b[2] || b[1] >= b[3]
            || Math.Abs(b[0]) > 180 || Math.Abs(b[2]) > 180
            || Math.Abs(b[1]) > 90 || Math.Abs(b[3]) > 90)
        {
            return Results.Json(ApiResponse<object>.Fail(
                "bounds 须为 [swLng, swLat, neLng, neLat],数值有效且西南角小于东北角"), statusCode: 400);
        }

        var boundsJson = System.Text.Json.JsonSerializer.Serialize(b);
        await SettingEndpoints.StageSettingsAsync(
            db, http, [($"farmland.{industry}.bounds", boundsJson)], ct);
        audit.Enqueue(
            http.User.CurrentUserId,
            http.User.CurrentUserName,
            "贴图标定",
            $"更新 {industry} 产业底图投影范围:{boundsJson}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResponse<FarmlandConfigSaveResult>.Ok(new FarmlandConfigSaveResult(industry, b)));
    }

    /// <summary>农田贴图配置(GET /api/industry-screen/farmland-config);bounds 为 [swLng, swLat, neLng, neLat]。</summary>
    public sealed record FarmlandConfigView(string? Image, double[]? Bounds, string? Blocks);

    /// <summary>贴图标定保存结果(PUT /api/industry-screen/farmland-config)。</summary>
    public sealed record FarmlandConfigSaveResult(string Industry, double[] Bounds);

    /// <summary>
    /// 农田地块配置(全部可配,不写死):
    /// image = settings 键 farmland.{产业}.image(绝对 URL,优先);否则约定文件端点;都没有则 null(前端回退行政地图)。
    /// bounds = settings 键 farmland.{产业}.bounds,JSON 数组 [swLng,swLat,neLng,neLat](农田图覆盖的地理范围,贴图投影依据)。
    /// blocks = settings 键 farmland.{产业}.blocks(URL);否则约定 GeoJSON 文件端点;都没有则 null(不画田块边界)。
    /// </summary>
    /// <summary>
    /// farmland.* 配置键的 URL 形状闸(2026-09-28 B18):仅放行 / 开头站内相对路径与 http(s)
    /// 绝对地址,其余(含 javascript:/data: 伪协议与含反斜杠的变形)一律视作未配置,回落内置缺省图。
    /// </summary>
    private static string? SafeConfigUrl(string? url) =>
        url is not null && (
            url.StartsWith('/') && !url.StartsWith("//") && !url.Contains('\\')
            || System.Text.RegularExpressions.Regex.IsMatch(url, @"^https?://", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            ? url
            : null;

    private static async Task<IResult> FarmlandConfigAsync(
        XsBigDataDbContext db, CancellationToken ct, string? industry = null)
    {
        if (industry is not null && !IsFarmlandIndustry(industry))
        {
            return Results.Json(ApiResponse<object>.Fail("未知产业"), statusCode: 400);
        }

        var keySuffix = industry ?? "default";
        // 审查修复 2026-10-07 P-8:image/blocks/bounds 三键原为三次单键往返,合并为一次按键集查询
        //(SettingEndpoints.ReadSettingsAsync 多键读法);缺键不在字典即未配置,语义同原逐键 FirstOrDefault
        var settings = await SettingEndpoints.ReadSettingsAsync(db,
            [$"farmland.{keySuffix}.image", $"farmland.{keySuffix}.blocks", $"farmland.{keySuffix}.bounds"], ct);
        var image = settings.GetValueOrDefault($"farmland.{keySuffix}.image");
        if (image is null && appEnvironment is not null && FindFarmlandFile(appEnvironment, keySuffix) is not null)
        {
            image = $"/api/industry-screen/farmland-image/{Uri.EscapeDataString(keySuffix)}";
        }

        string? blocksUrl = settings.GetValueOrDefault($"farmland.{keySuffix}.blocks");
        // 2026-09-28(B18):两个配置键读取侧做 URL 形状校验——现状应用内无写入端点、仅直写库可污染,
        // 且 <img src>/<fetch> 对 javascript: 亦不执行,属卫生性防御:拦截伪协议/异常形态,
        // 防未来补"可配置底图"功能时把任意串当 URL 下发。仅放行站内相对路径与 http(s) 绝对地址
        image = SafeConfigUrl(image);
        blocksUrl = SafeConfigUrl(blocksUrl);
        if (blocksUrl is null && appEnvironment is not null)
        {
            var blocksFile = Path.Combine(FarmlandDir(appEnvironment), $"{keySuffix}.geojson");
            if (File.Exists(blocksFile))
            {
                blocksUrl = $"/api/industry-screen/farmland-blocks/{Uri.EscapeDataString(keySuffix)}";
            }
        }

        double[]? bounds = null;
        var boundsRaw = settings.GetValueOrDefault($"farmland.{keySuffix}.bounds");
        if (boundsRaw is not null)
        {
            try
            {
                bounds = System.Text.Json.JsonSerializer.Deserialize<double[]>(boundsRaw);
                if (bounds is not { Length: 4 })
                {
                    bounds = null;
                }
            }
            catch (System.Text.Json.JsonException)
            {
                bounds = null; // 配置写错不炸接口,按未配置处理
            }
        }

        return Results.Ok(ApiResponse<FarmlandConfigView>.Ok(
            new FarmlandConfigView(image, bounds, blocksUrl)));
    }

    /// <summary>按产业输出农田底图文件(支持 webp/png/jpg;不存在回 404,前端回退行政地图)。</summary>
    private static IResult FarmlandImageAsync(string industry)
    {
        if (!IsFarmlandIndustry(industry))
        {
            return Results.NotFound();
        }

        var file = appEnvironment is null ? null : FindFarmlandFile(appEnvironment, industry);
        return file is null ? Results.NotFound() : Results.File(file);
    }

    /// <summary>按产业输出田块边界 GeoJSON 文件(不存在回 404)。</summary>
    private static IResult FarmlandBlocksAsync(string industry)
    {
        if (!IsFarmlandIndustry(industry) || appEnvironment is null)
        {
            return Results.NotFound();
        }

        var file = Path.Combine(FarmlandDir(appEnvironment), $"{industry}.geojson");
        return File.Exists(file)
            ? Results.File(file, "application/geo+json")
            : Results.NotFound();
    }

    /// <summary>探测产业底图文件(优先 webp)。</summary>
    private static string? FindFarmlandFile(IWebHostEnvironment env, string industry)
    {
        return new[] { "avif", "webp", "png", "jpg", "jpeg" }
            .Select(ext => Path.Combine(FarmlandDir(env), $"{industry}.{ext}"))
            .FirstOrDefault(File.Exists);
    }
}
