using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Caching.Memory;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.System;
using XsBigData.Api.Features.Settings;

namespace XsBigData.Api.Features.DeviceInfo;

/// <summary>
/// 设备信息大屏的第三方"农联网"平台接入(老版 index_device.js 复刻):
/// 平台地址/账号/密码存 system_settings(密码 DataProtection 加密,不回显),域名失效或更换时改设置即可,无需改代码。
/// 采集点位清单来自老版静态 index_devices.json(6 园区 28 点,内置常量,不依赖平台可达);
/// 实时读数经本端点代理(登录令牌缓存单飞),平台不可达时回 502 并给明确原因。
/// 文件说明(审查修复 2026-10-07 A-7):本文件初版由 gen.py 模板生成(点位 JSON 内嵌段);
/// gen.py 已随仓库解耦停用(旧仓绝对路径在本仓失效,模板亦未随迁),此后本文件转为常规手工维护,
/// 点位清单如需调整直接编辑下方 CollectPointsJson 常量即可。
/// </summary>
public static class NonglianwangEndpoints
{
    private const string ProtectorPurpose = "XsBigData:NonglianwangCredential";
    private const string UrlKey = "external.nonglianwang.url";
    private const string UsernameKey = "external.nonglianwang.username";
    private const string PasswordKey = "external.nonglianwang.password";

    /// <summary>采集点静态清单(老版 js/index_devices.json 原样内嵌,坐标 BD-09)。</summary>
    private const string CollectPointsJson = "[{\"title\":\"智慧恬园\",\"data\":[{\"deviceId\":\"00305\",\"name\":\"1号点\",\"lon\":120.4586876,\"lat\":31.65570189},{\"deviceId\":\"00306\",\"name\":\"2号点\",\"lon\":120.45971162068906,\"lat\":31.65476446172245},{\"deviceId\":\"00307\",\"name\":\"3号点\",\"lon\":120.4598553495704,\"lat\":31.656247352727043}]},{\"title\":\"太湖水稻研究所\",\"data\":[{\"deviceId\":\"00295\",\"name\":\"1号点\",\"lon\":120.48357061503408,\"lat\":31.645296836137742},{\"deviceId\":\"00296\",\"name\":\"2号点\",\"lon\":120.48766688815958,\"lat\":31.646065348553247},{\"deviceId\":\"00297\",\"name\":\"3号点\",\"lon\":120.49003841470592,\"lat\":31.64747939463553},{\"deviceId\":\"00298\",\"name\":\"4号点\",\"lon\":120.4852415,\"lat\":31.64767914},{\"deviceId\":\"00299\",\"name\":\"5号点\",\"lon\":120.4795103,\"lat\":31.64890873},{\"deviceId\":\"00300\",\"name\":\"6号点\",\"lon\":120.482834,\"lat\":31.65006145},{\"deviceId\":\"00301\",\"name\":\"7号点\",\"lon\":120.48743298832365,\"lat\":31.649646531803032},{\"deviceId\":\"00302\",\"name\":\"8号点\",\"lon\":120.49088248148196,\"lat\":31.650199835244045},{\"deviceId\":\"00303\",\"name\":\"9号点\",\"lon\":120.4807679,\"lat\":31.65172134},{\"deviceId\":\"00304\",\"name\":\"10号点\",\"lon\":120.482295,\"lat\":31.65315067}]},{\"title\":\"索宜生态园\",\"data\":[{\"deviceId\":\"00305\",\"name\":\"1号点\",\"lon\":120.4594062,\"lat\":31.64958499},{\"deviceId\":\"00306\",\"name\":\"2号点\",\"lon\":120.4602506,\"lat\":31.65007682},{\"deviceId\":\"00307\",\"name\":\"3号点\",\"lon\":120.4610591,\"lat\":31.65072234}]},{\"title\":\"蒋健康农场\",\"data\":[{\"deviceId\":\"00308\",\"name\":\"1号点\",\"lon\":120.46432857060702,\"lat\":31.648539914943182},{\"deviceId\":\"00309\",\"name\":\"2号点\",\"lon\":120.46303501067264,\"lat\":31.648140300029908},{\"deviceId\":\"00310\",\"name\":\"3号点\",\"lon\":120.4653709,\"lat\":31.6471873},{\"deviceId\":\"00311\",\"name\":\"4号点\",\"lon\":120.4642031,\"lat\":31.64637269},{\"deviceId\":\"00312\",\"name\":\"5号点\",\"lon\":120.46528111485067,\"lat\":31.648962403016434},{\"deviceId\":\"00313\",\"name\":\"6号点\",\"lon\":120.4657842,\"lat\":31.64594233}]},{\"title\":\"金芝玉叶\",\"data\":[{\"deviceId\":\"00314\",\"name\":\"1号点\",\"lon\":120.471479422869,\"lat\":31.6467798796791},{\"deviceId\":\"00315\",\"name\":\"2号点\",\"lon\":120.470329591816,\"lat\":31.6458576711684},{\"deviceId\":\"00316\",\"name\":\"3号点\",\"lon\":120.46944925241698,\"lat\":31.64545804461155}]},{\"title\":\"天生果业\",\"data\":[{\"deviceId\":\"00317\",\"name\":\"1号点\",\"lon\":120.47580925542786,\"lat\":31.64375979206084},{\"deviceId\":\"00318\",\"name\":\"2号点\",\"lon\":120.4744078988323,\"lat\":31.64323719122918},{\"deviceId\":\"00319\",\"name\":\"3号点\",\"lon\":120.47663569649704,\"lat\":31.644466835523307}]}]";

    public static IEndpointRouteBuilder MapNonglianwangEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/device-info").WithTags("设备信息大屏");
        group.MapGet("/collect-points", GetCollectPointsAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<DeviceInfoCollectArea>>();
        group.MapGet("/realtime/{deviceId}", GetRealtimeAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<JsonElement>();
        group.MapGet("/status/{deviceId}", GetStatusAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<DeviceInfoStatusCount>();
        group.MapGet("/history/{deviceId}", GetHistoryAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<JsonElement>();
        group.MapGet("/warnings/{deviceId}", GetWarningsAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<JsonElement>();
        group.MapGet("/config", GetConfigAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope<DeviceInfoConfig>();
        group.MapPut("/config", SaveConfigAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope<DeviceInfoConfigSaveResult>();
        return app;
    }

    /// <summary>采集点静态清单(坐标为 BD-09,前端上腾讯地图前自行转 GCJ-02)。
    /// 审查 XS-PERF-13:约 4KB 内嵌 JSON 提为 static readonly 预解析,不再每请求重复反序列化。</summary>
    private static readonly IReadOnlyList<DeviceInfoCollectArea> CollectPoints = JsonSerializer.Deserialize<List<DeviceInfoCollectArea>>(
        CollectPointsJson, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private static IResult GetCollectPointsAsync()
    {
        return Results.Ok(ApiResponse<IReadOnlyList<DeviceInfoCollectArea>>.Ok(CollectPoints));
    }

    /// <summary>读取平台配置(密码不回显)。</summary>
    private static async Task<IResult> GetConfigAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var rows = await SettingEndpoints.ReadSettingsAsync(db, new[] { UrlKey, UsernameKey, PasswordKey }, ct);
        return Results.Ok(ApiResponse<DeviceInfoConfig>.Ok(new DeviceInfoConfig(
            rows.GetValueOrDefault(UrlKey),
            rows.GetValueOrDefault(UsernameKey),
            rows.GetValueOrDefault(PasswordKey) is not null)));
    }

    /// <summary>保存平台配置(密码留空 = 不修改)。</summary>
    private static async Task<IResult> SaveConfigAsync(
        NonglianwangConfigRequest req, XsBigDataDbContext db, HttpContext http,
        IDataProtectionProvider protector, AuditService audit, CancellationToken ct)
    {
        var baseUrl = req.BaseUrl?.Trim().TrimEnd('/');
        string? urlError = null;
        if (string.IsNullOrEmpty(baseUrl) || (urlError = SettingEndpoints.ValidateExternalUrl(baseUrl)) is not null)
        {
            return Results.Json(ApiResponse<object>.Fail(urlError ?? "平台地址不合法"), statusCode: 400);
        }

        // 地址/账号沿用通用 upsert 语义(清空 = 删除);密码单独处理:留空 = 不修改
        // (批量 upsert 的 null = 删键语义会误删已存密码,故密码不进批量,单独分支)
        await SettingEndpoints.StageSettingsAsync(
            db, http,
            new[] { (UrlKey, (string?)baseUrl), (UsernameKey, (string?)req.Username?.Trim()) },
            ct);
        await db.SaveChangesAsync(ct);

        var passwordChanged = false;
        var password = req.Password?.Trim();
        if (!string.IsNullOrEmpty(password))
        {
            var row = await db.SystemSettings.FirstOrDefaultAsync(s => s.Key == PasswordKey, ct);
            var enc = protector.CreateProtector(ProtectorPurpose).Protect(password);
            if (row is null)
            {
                db.SystemSettings.Add(new SystemSetting
                {
                    Key = PasswordKey,
                    Value = enc,
                    UpdaterId = http.User.CurrentUserId,
                    UpdateTime = Infrastructure.BeijingClock.Now,
                });
            }
            else
            {
                row.Value = enc;
                row.UpdaterId = http.User.CurrentUserId;
                row.UpdateTime = Infrastructure.BeijingClock.Now;
            }

            passwordChanged = true;
        }

        audit.Enqueue(
            http.User.CurrentUserId,
            http.User.CurrentUserName,
            "农联网平台配置",
            $"更新平台地址与账号;密码:{(passwordChanged ? "已更新" : "未变更")}");
        await db.SaveChangesAsync(ct);

        NonglianwangTokenService.ResetCache();
        return Results.Ok(ApiResponse<DeviceInfoConfigSaveResult>.Ok(new DeviceInfoConfigSaveResult(baseUrl)));
    }

    /// <summary>平台请求端点级限时(审查 L-7):共享 HttpClient 默认超时近百秒,上游挂起会拖住大屏请求。</summary>
    private static readonly TimeSpan UpstreamTimeout = TimeSpan.FromSeconds(15);

    /// <summary>
    /// 平台 GET 统一代理:凭据解密 → 令牌(缓存)→ 携带 Bearer 请求 → 校验信封返回 AppendData。
    /// 未配置/网络不通/信封异常一律抛 InvalidOperationException,由各端点收敛为 502;
    /// 上游业务 Message 只进日志,异常消息恒为固定文案(文案收口,2026-10-13)。
    /// </summary>
    private static async Task<JsonElement> PlatformGetAppendDataAsync(
        XsBigDataDbContext db, NonglianwangTokenService tokens, IHttpClientFactory factory,
        IDataProtectionProvider protector, ILogger logger, string path, CancellationToken ct)
    {
        var (baseUrl, username, password) = await ReadCredentialAsync(db, protector, ct)
            ?? throw new InvalidOperationException("农联网平台未配置,请到系统设置维护");
        var (authToken, _) = await tokens.GetTokenAsync(baseUrl, username, password, ct);
        var client = factory.CreateClient(ExternalServices.ProxyHttpClientName);
        using var req = new HttpRequestMessage(HttpMethod.Get, baseUrl + path);
        req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", authToken);
        // 审查 L-7:linked-CTS 端点级超时,上游挂起不再吃满共享 HttpClient 默认超时
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(UpstreamTimeout);
        // 审查修复 2026-10-07 Q-1:加 ResponseHeadersRead 头到即返,响应体由下方流式限长读取——
        // 默认 ResponseContentRead 返回时响应体已整体缓冲,限长读取形同虚设
        using var response = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        await using var bodyStream = await response.Content.ReadAsStreamAsync(timeout.Token);
        // 审查 XS-NET-07:上游响应流式读取 + 大小上限(与通用代理同款 8MB),防异常上游拖垮 API 内存
        var body = System.Text.Encoding.UTF8.GetString(await HttpBodyReader.ReadCappedBodyAsync(bodyStream, ct));
        using var doc = JsonDocument.Parse(body);
        var root = doc.RootElement;
        if (root.TryGetProperty("AppendData", out var append))
        {
            return append.Clone();
        }
        var message = root.TryGetProperty("Message", out var m) ? m.GetString() : null;
        // 审查 XS-NET-07:原始响应体不透传;文案收口——上游业务 Message 只进日志留痕,
        // 异常消息固定(各端点 catch 后收敛的 502 文案不携带上游原文)
        logger.LogWarning("农联网平台信封异常(path:{Path}) message:{Message}", path, message ?? "响应缺少预期字段");
        throw new InvalidOperationException("设备平台响应异常,请稍后重试");
    }

    /// <summary>设备状态上游结果的短缓存 TTL(审查修复 2026-10-07 P-3):大屏轮询高频,30-60s 取中。</summary>
    private static readonly TimeSpan StatusCacheTtl = TimeSpan.FromSeconds(45);

    /// <summary>带 45s 短缓存的平台 AppendData 查询(审查修复 2026-10-07 P-3):
    /// 缓存键 = (deviceId, path,path 内含 searchType,两类清单天然分键);状态计数不随用户数据范围变化
    /// (端点统一 ScreenView 权限面,响应无用户维度),可安全共享缓存。
    /// 回源走 CacheEntryLoader 单飞 + 自建 scope(冷缓存并发不穿透、不捕获请求作用域 DbContext);
    /// 键空间随采集点数量级有限(28 点 × 2 类),符合 CacheEntryLoader"少数固定 key"前提。
    /// 回源失败不落缓存(负结果不缓存),下次请求照常重试,降级语义不变。</summary>
    private static Task<JsonElement> GetAppendDataWithCacheAsync(
        IMemoryCache cache, IServiceScopeFactory scopeFactory, string deviceId, string path, CancellationToken ct)
    {
        return CacheEntryLoader.GetOrCreateAsync(cache, $"nlw:status:{deviceId}:{path}", StatusCacheTtl,
            async (backfillScopeFactory, backfillCt) =>
            {
                using var scope = backfillScopeFactory.CreateScope();
                return await PlatformGetAppendDataAsync(
                    scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>(),
                    scope.ServiceProvider.GetRequiredService<NonglianwangTokenService>(),
                    scope.ServiceProvider.GetRequiredService<IHttpClientFactory>(),
                    scope.ServiceProvider.GetRequiredService<IDataProtectionProvider>(),
                    scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(NonglianwangEndpoints)),
                    path, backfillCt);
            }, scopeFactory);
    }

    /// <summary>设备状态(传感/控制的在线与离线数;口径同老版:Disabled 视为离线)。</summary>
    private static async Task<IResult> GetStatusAsync(
        IMemoryCache cache, IServiceScopeFactory scopeFactory, CancellationToken ct, string deviceId)
    {
        try
        {
            // 审查修复 2026-10-07 P-3:两次上游调用改并行(原串行最坏 2×15s=30s,WhenAll 后最坏 15s)
            var sensingTask = GetAppendDataWithCacheAsync(cache, scopeFactory, deviceId,
                "/api/AutoControlLogic/SensorDeviceList?deviceId=" + Uri.EscapeDataString(deviceId) + "&searchType=1", ct);
            var ctrlTask = GetAppendDataWithCacheAsync(cache, scopeFactory, deviceId,
                "/api/AutoControlLogic/SensorDeviceList?deviceId=" + Uri.EscapeDataString(deviceId) + "&searchType=2", ct);
            await Task.WhenAll(sensingTask, ctrlTask);
            var sensing = await sensingTask;
            var ctrl = await ctrlTask;
            return Results.Ok(ApiResponse<DeviceInfoStatusCount>.Ok(new DeviceInfoStatusCount(
                CountOnline(sensing),
                CountOnline(ctrl))));
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw; // 审查 L-7:客户端断开交框架处理,只有上游超时才收敛 502
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException
            or InvalidOperationException or CryptographicException)
        {
            return Results.Json(ApiResponse<object>.Fail("农联网平台暂不可用,请稍后重试"), statusCode: 502);
        }
    }

    /// <summary>老版在线口径:!Disabled 为在线。</summary>
    private static DeviceInfoOnlineCount CountOnline(JsonElement list)
    {
        var total = list.GetArrayLength();
        var online = 0;
        foreach (var item in list.EnumerateArray())
        {
            if (item.TryGetProperty("Disabled", out var disabled) && disabled.ValueKind == JsonValueKind.False)
            {
                online++;
            }
        }

        return new DeviceInfoOnlineCount(online, total - online);
    }

    /// <summary>历史数据(原始 ColumnNames/Rows 结构,前端按 SurveyName 取序列)。</summary>
    private static async Task<IResult> GetHistoryAsync(
        XsBigDataDbContext db, NonglianwangTokenService tokens, IHttpClientFactory factory,
        IDataProtectionProvider protector, ILoggerFactory loggerFactory, CancellationToken ct, string deviceId)
    {
        try
        {
            var data = await PlatformGetAppendDataAsync(db, tokens, factory, protector,
                loggerFactory.CreateLogger(typeof(NonglianwangEndpoints)),
                "/api/historydata?objectId=" + Uri.EscapeDataString(deviceId), ct);
            return Results.Ok(ApiResponse<JsonElement>.Ok(data));
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw; // 审查 L-7:客户端断开交框架处理,只有上游超时才收敛 502
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException
            or InvalidOperationException or CryptographicException)
        {
            return Results.Json(ApiResponse<object>.Fail("农联网平台暂不可用,请稍后重试"), statusCode: 502);
        }
    }

    /// <summary>报警统计(按传感器的报警量,含原因)。</summary>
    private static async Task<IResult> GetWarningsAsync(
        XsBigDataDbContext db, NonglianwangTokenService tokens, IHttpClientFactory factory,
        IDataProtectionProvider protector, ILoggerFactory loggerFactory, CancellationToken ct, string deviceId)
    {
        try
        {
            var data = await PlatformGetAppendDataAsync(db, tokens, factory, protector,
                loggerFactory.CreateLogger(typeof(NonglianwangEndpoints)),
                "/api/WarningsStatistics?objectId=" + Uri.EscapeDataString(deviceId), ct);
            return Results.Ok(ApiResponse<JsonElement>.Ok(data));
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw; // 审查 L-7:客户端断开交框架处理,只有上游超时才收敛 502
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException
            or InvalidOperationException or CryptographicException)
        {
            return Results.Json(ApiResponse<object>.Fail("农联网平台暂不可用,请稍后重试"), statusCode: 502);
        }
    }

    /// <summary>第三方平台实时读数代理(GET api/v2/realtimerecord/{deviceId},登录令牌缓存复用)。</summary>
    private static async Task<IResult> GetRealtimeAsync(
        XsBigDataDbContext db, NonglianwangTokenService tokens, IHttpClientFactory factory,
        IDataProtectionProvider protector, ILoggerFactory loggerFactory,
        CancellationToken ct, string deviceId)
    {
        // 本类是 static class 不能作 ILogger<> 类型参数,用工厂按类型名创建同类别 logger
        var logger = loggerFactory.CreateLogger(typeof(NonglianwangEndpoints));
        var settings = await ReadCredentialAsync(db, protector, ct);
        if (settings is null)
        {
            return Results.Json(ApiResponse<object>.Fail("农联网平台未配置,请到系统设置维护"), statusCode: 502);
        }

        var (baseUrl, username, password) = settings.Value;
        try
        {
            var (authToken, _) = await tokens.GetTokenAsync(baseUrl, username, password, ct);
            var client = factory.CreateClient(ExternalServices.ProxyHttpClientName);
            using var req = new HttpRequestMessage(HttpMethod.Get,
                baseUrl + "/api/v2/realtimerecord/" + Uri.EscapeDataString(deviceId));
            req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", authToken);
            // 审查 L-7:同款端点级超时
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(UpstreamTimeout);
            // 审查修复 2026-10-07 Q-1:同款 ResponseHeadersRead + 流式限长读取
            using var response = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            await using var bodyStream = await response.Content.ReadAsStreamAsync(timeout.Token);
            // 审查 XS-NET-07:同款 8MB 上限
            var body = System.Text.Encoding.UTF8.GetString(await HttpBodyReader.ReadCappedBodyAsync(bodyStream, timeout.Token));
            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            // 平台信封:Message == 'Success' 时 AppendData.Data 为读数数组
            if (root.TryGetProperty("AppendData", out var append) && append.TryGetProperty("Data", out var data))
            {
                return Results.Ok(ApiResponse<JsonElement>.Ok(data.Clone()));
            }
            var message = root.TryGetProperty("Message", out var m) ? m.GetString() : null;
            // 审查 L-1:与 PlatformGetAppendDataAsync 的 XS-NET-07 口径对齐——上游原始响应体可能含
            // HTML 错误页/堆栈等第三方内部信息,不透传前端。文案收口(2026-10-13):上游业务 Message
            // 只进日志(结构化字段:HTTP 状态 + Message + 长度,不落原始响应体——可能携带令牌/内部报文),
            // 用户侧统一固定文案
            logger.LogWarning("农联网 realtime 平台信封异常(deviceId:{DeviceId}) http:{StatusCode} message:{Message} bodyLength:{Length}",
                deviceId, (int)response.StatusCode, message, body.Length);
            return Results.Json(
                ApiResponse<object>.Fail("设备平台响应异常,请稍后重试"),
                statusCode: 502);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw; // 审查 L-7:客户端断开交框架处理,只有上游超时才收敛 502
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException
            or InvalidOperationException or CryptographicException)
        {
            return Results.Json(ApiResponse<object>.Fail("农联网平台暂不可用,请稍后重试"), statusCode: 502);
        }
    }

    /// <summary>读取平台凭据(密码解密);未配置完整时返回 null。</summary>
    private static async Task<(string BaseUrl, string Username, string Password)?> ReadCredentialAsync(
        XsBigDataDbContext db, IDataProtectionProvider protector, CancellationToken ct)
    {
        var rows = await SettingEndpoints.ReadSettingsAsync(db, new[] { UrlKey, UsernameKey, PasswordKey }, ct);
        var baseUrl = rows.GetValueOrDefault(UrlKey);
        var username = rows.GetValueOrDefault(UsernameKey);
        var passwordEnc = rows.GetValueOrDefault(PasswordKey);
        if (string.IsNullOrEmpty(baseUrl) || string.IsNullOrEmpty(username) || string.IsNullOrEmpty(passwordEnc))
        {
            return null;
        }

        try
        {
            var password = protector.CreateProtector(ProtectorPurpose).Unprotect(passwordEnc);
            return (baseUrl, username, password);
        }
        catch (CryptographicException)
        {
            return null;
        }
    }

    /// <summary>采集点分区(GET /api/device-info/collect-points)。</summary>
    public sealed record DeviceInfoCollectArea(string Title, IReadOnlyList<DeviceInfoCollectPoint> Data);

    /// <summary>采集点(deviceId 为平台字符串编号,非本地主键)。</summary>
    public sealed record DeviceInfoCollectPoint(string DeviceId, string Name, double Lon, double Lat);

    /// <summary>设备在线计数(GET /api/device-info/status/{deviceId})。</summary>
    public sealed record DeviceInfoStatusCount(DeviceInfoOnlineCount Sensing, DeviceInfoOnlineCount Ctrl);

    /// <summary>单类设备在线/离线数。</summary>
    public sealed record DeviceInfoOnlineCount(int Online, int Offline);

    /// <summary>平台配置(GET /api/device-info/config;密码不回显)。</summary>
    public sealed record DeviceInfoConfig(string? BaseUrl, string? Username, bool HasPassword);

    /// <summary>平台配置保存结果(PUT /api/device-info/config)。</summary>
    public sealed record DeviceInfoConfigSaveResult(string? BaseUrl);

    public sealed record NonglianwangConfigRequest(string? BaseUrl, string? Username, string? Password);
}

/// <summary>农联网平台登录令牌服务(单飞 + 缓存,模式同 MachineryTokenService)。
/// 审查 N-3:缓存快照用不可变 record + volatile 静态引用——可空元组读写非原子,且静态字段
/// 跨请求共享,撕裂读风险更高;引用赋值天然原子,ResetCache 置 null 亦原子。</summary>
public sealed class NonglianwangTokenService(IHttpClientFactory factory, ILogger<NonglianwangTokenService> logger, TimeProvider clock)
{
    private static readonly SemaphoreSlim Gate = new(1, 1);

    private sealed record CachedToken(string Key, string Token, DateTimeOffset ExpiresAt);

    private static volatile CachedToken? Cache;

    /// <summary>登录失败负缓存 TTL:失败后窗口内后续请求直接快速失败,不再进 Gate 排队重试登录——
    /// 防上游故障时每个请求都串行等待一次注定失败的登录,把上游故障放大为本服务请求堆积。</summary>
    private static readonly TimeSpan FailureCacheTtl = TimeSpan.FromSeconds(30);

    /// <summary>负缓存快速失败的对外文案(与各端点上游不可用的固定 502 文案一致)。</summary>
    private const string FastFailMessage = "农联网平台暂不可用,请稍后重试";

    /// <summary>负缓存标记:失败凭据键 + 到期时刻(Unix 毫秒,Interlocked 原子读写)。
    /// 键按凭据摘要隔离——凭据改换后新键不命中旧标记;两字段分开读写,键不匹配时到期时刻无意义,
    /// 最坏情况只是多打一次注定失败的登录,无正确性影响。</summary>
    private static volatile string? failureKey;

    private static long failureUntilMs;

    private bool IsLoginFailed(string key) =>
        failureKey == key && Interlocked.Read(ref failureUntilMs) > clock.GetUtcNow().ToUnixTimeMilliseconds();

    private void MarkLoginFailed(string key)
    {
        failureKey = key;
        Interlocked.Exchange(ref failureUntilMs, clock.GetUtcNow().Add(FailureCacheTtl).ToUnixTimeMilliseconds());
    }

    private static void ClearLoginFailure()
    {
        failureKey = null;
        Interlocked.Exchange(ref failureUntilMs, 0);
    }

    /// <summary>配置变更后清空缓存(下次请求重新登录);负缓存一并清除,新凭据立即可试。</summary>
    public static void ResetCache()
    {
        Cache = null;
        ClearLoginFailure();
    }

    /// <summary>缓存键:凭据改换即失效;密码经 SHA-256 后才进键,明文不长期驻留静态字段(审查 L-3)。</summary>
    private static string CacheKey(string baseUrl, string username, string password) =>
        Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes($"{baseUrl}|{username}|{password}")));

    /// <summary>取可用令牌:命中未过期缓存直接返回,否则代登一次(并发只放一个请求穿透)。缓存键为凭据 SHA-256 摘要(审查 L-3)。</summary>
    public async Task<(string Token, DateTimeOffset ExpiresAt)> GetTokenAsync(
        string baseUrl, string username, string password, CancellationToken ct)
    {
        // B9:使用侧兜底——直写库换成私网地址的配置在出站前拦下(缓存命中路径同样受检)
        SettingEndpoints.AssertNotReservedHost(baseUrl);
        var key = CacheKey(baseUrl, username, password);
        if (Cache is { } hit && hit.Key == key && hit.ExpiresAt > clock.GetUtcNow())
        {
            return (hit.Token, hit.ExpiresAt);
        }

        // 登录失败负缓存(审查 2026-09-28):窗口内直接快速失败(对外口径与上游不可用一致),
        // 不再进 Gate 排队重试——防上游故障被逐请求重放放大
        if (IsLoginFailed(key))
        {
            throw new InvalidOperationException(FastFailMessage);
        }

        await Gate.WaitAsync(ct);
        try
        {
            if (Cache is { } fresh && fresh.Key == key && fresh.ExpiresAt > clock.GetUtcNow())
            {
                return (fresh.Token, fresh.ExpiresAt);
            }

            try
            {
                var (token, expiresAt) = await LoginAsync(baseUrl, username, password, ct, factory);
                ClearLoginFailure();
                Cache = new CachedToken(key, token, expiresAt);
                return (token, expiresAt);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw; // 调用方取消不属登录失败,不写负缓存
            }
            catch (Exception ex)
            {
                MarkLoginFailed(key);
                logger.LogWarning("农联网平台登录失败,负缓存 {Seconds} 秒内对该凭据快速失败:{Reason}",
                    (int)FailureCacheTtl.TotalSeconds, ex.Message);
                throw;
            }
        }
        finally
        {
            Gate.Release();
        }
    }

    /// <summary>OAuth 密码模式登录(POST {base}/Token);expires_in 缺省按 1 小时,提前 5 分钟过期。</summary>
    private async Task<(string Token, DateTimeOffset ExpiresAt)> LoginAsync(
        string baseUrl, string username, string password, CancellationToken ct, IHttpClientFactory factory)
    {
        var client = factory.CreateClient(ExternalServices.ProxyHttpClientName);
        using var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "password",
            ["username"] = username,
            ["password"] = password,
        });
        // 审查 L-7:登录请求同样限时,上游挂起时不吃满共享 HttpClient 默认超时
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(15));
        // 审查修复 2026-10-07 Q-1:PostAsync 便捷重载没有 ResponseHeadersRead 形态,改显式 SendAsync
        using var loginRequest = new HttpRequestMessage(HttpMethod.Post, baseUrl + "/Token") { Content = content };
        using var response = await client.SendAsync(loginRequest, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        await using var bodyStream = await response.Content.ReadAsStreamAsync(timeout.Token);
        // 审查 XS-NET-07:上游响应流式读取 + 大小上限(与通用代理同款 8MB),防异常上游拖垮 API 内存
        var body = System.Text.Encoding.UTF8.GetString(await HttpBodyReader.ReadCappedBodyAsync(bodyStream, timeout.Token));
        using var doc = JsonDocument.Parse(body);
        var root = doc.RootElement;
        if (root.TryGetProperty("error_description", out var err))
        {
            // 审查 XS-NET-09:登录失败细节(含上游返回)进服务端日志;logger 参数原先未使用
            logger.LogWarning("农联网平台登录被拒绝:{Detail}", err.GetString());
            throw new InvalidOperationException("农联网平台登录被拒绝(账号或密码/地址有误)");
        }

        if (!root.TryGetProperty("access_token", out var tokenEl))
        {
            // 安全审查 S5(2026-09-12):登录响应可能已含令牌(字段名变体等),原文不进日志,
            // 只记 HTTP 状态与长度定位问题
            logger.LogWarning("农联网平台登录响应缺少 access_token:http:{StatusCode} bodyLength:{Length}",
                (int)response.StatusCode, body.Length);
            throw new InvalidOperationException("农联网平台登录响应缺少 access_token");
        }

        var expiresIn = root.TryGetProperty("expires_in", out var expEl) && expEl.TryGetInt32(out var sec)
            ? TimeSpan.FromSeconds(sec)
            : TimeSpan.FromHours(1);
        return (tokenEl.GetString() ?? "", clock.GetUtcNow() + expiresIn - TimeSpan.FromMinutes(5));
    }
}
