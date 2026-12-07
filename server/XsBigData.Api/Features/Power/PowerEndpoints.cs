using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using XsBigData.Api.Features.Settings;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Power;

/// <summary>
/// 综合用电大屏的报警信息列表(老版 BI/Getps_readdatalogList 复刻):
/// 老版从 9930 BI 服务器拉取"紫泉综合能源管理平台"的变压器报警记录,接口沿用其原地址(空 token 即可访问);
/// 响应 datas.list 为内嵌 JSON 字符串,服务端二次解析后回平铺数组。平台侧数据停留在 2020 年,展示为历史记录。
/// 审查 M-4:结果按 5 分钟 TTL 缓存(数据陈旧且大屏高频轮询,不必每次穿透旧 BI);
/// 上游失败回退最近一次成功值(同天气口径:历史展示宁旧值不报错)。
/// </summary>
public static class PowerEndpoints
{
    /// <summary>老 BI 服务器接口地址(common.js 的 LocalServerUrl 口径)。</summary>
    private const string BiUrl = "http://36.156.143.17:8095/kyzhyq/BI/Getps_readdatalogList";

    /// <summary>单次返回行数上限(审查 M-4:异常/受控上游可塞出超长列表,截断到展示够用的量)。</summary>
    private const int MaxRows = 500;

    private static readonly TimeSpan CacheTtl = TimeSpan.FromMinutes(5);

    /// <summary>IMemoryCache 键。</summary>
    internal const string CacheKey = "power:alarms";

    /// <summary>同一宿主最近一次成功值，与五分钟缓存的过期时间分开。</summary>
    private const string LastKnownCacheKey = "power:alarms:last-known";

    /// <summary>报警记录行(老版表格列:厂站/通道/设备/记录时间/报警状态)。</summary>
    public sealed record PowerAlarmRow(
        string StationName,
        string ChannelName,
        string DeviceName,
        string LogTime);

    public static IEndpointRouteBuilder MapPowerEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/power")
            .MapGet("/alarms", GetAlarmsAsync)
            .RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<PowerAlarmRow>>();
        return app;
    }

    private static async Task<IResult> GetAlarmsAsync(
        XsBigDataDbContext db, IHttpClientFactory factory, IMemoryCache cache,
        ILoggerFactory loggerFactory, CancellationToken ct)
    {
        var logger = loggerFactory.CreateLogger(typeof(PowerEndpoints));

        // 审查 M-4:TTL 缓存命中直接返回(口径同 WeatherEndpoints)
        if (cache.TryGetValue(CacheKey, out IReadOnlyList<PowerAlarmRow>? hit) && hit is not null)
        {
            return Results.Ok(ApiResponse<IReadOnlyList<PowerAlarmRow>>.Ok(hit));
        }

        try
        {
            var fresh = await FetchAsync(db, factory, ct);
            cache.Set(CacheKey, fresh, CacheTtl);
            cache.Set(LastKnownCacheKey, fresh);
            return Results.Ok(ApiResponse<IReadOnlyList<PowerAlarmRow>>.Ok(fresh));
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw; // 客户端断开,交由框架处理
        }
        catch (Exception ex)
        {
            // 审查 L-1:上游/DNS/解析细节只进服务端日志,客户端一律固定文案
            logger.LogWarning(ex, "老 BI 报警列表获取失败");
            if (cache.TryGetValue(LastKnownCacheKey, out IReadOnlyList<PowerAlarmRow>? stale) && stale is not null)
            {
                return Results.Ok(ApiResponse<IReadOnlyList<PowerAlarmRow>>.Ok(stale));
            }

            return Results.Json(ApiResponse<IReadOnlyList<PowerAlarmRow>>.Fail("电力数据服务暂不可用,请稍后重试"),
                statusCode: StatusCodes.Status502BadGateway);
        }
    }

    /// <summary>拉取并解析老 BI 报警列表(失败/信封异常一律抛出,由调用方统一收敛)。</summary>
    private static async Task<IReadOnlyList<PowerAlarmRow>> FetchAsync(
        XsBigDataDbContext db, IHttpClientFactory factory, CancellationToken ct)
    {
        var client = factory.CreateClient(ExternalServices.ProxyHttpClientName);
        // 审查 2026-09-08 A-17:①不改共享 HttpClient 的 Timeout(会污染其它代理端点),改 linked-CTS 限时;
        // ②上游地址走 system_settings(设置页"外部服务"已有 external.bi9930 项),缺省回退编译期默认
        var configured = (await SettingEndpoints.ReadSettingsAsync(
                db, [SettingEndpoints.ExternalKeys.Bi9930], ct))
            .GetValueOrDefault(SettingEndpoints.ExternalKeys.Bi9930)?.Trim();
        var url = string.IsNullOrWhiteSpace(configured)
            ? BiUrl
            : configured.TrimEnd('/') + "/BI/Getps_readdatalogList";
        // B9:使用侧兜底——直写库换成私网地址的配置在出站前拦下(硬编码缺省为公网地址,不受影响)
        SettingEndpoints.AssertNotReservedHost(url);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(15));
        using var request = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = new StringContent(
                JsonSerializer.Serialize(new { token = string.Empty, loginUserId = string.Empty }),
                Encoding.UTF8,
                "application/json"),
        };
        // 审查 M-4:ResponseHeadersRead + 流式读取响应体,套用与通用代理同款 8MB 上限——
        // 异常或受控上游不再能把任意大响应整体拖进内存
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        await using var bodyStream = await response.Content.ReadAsStreamAsync(timeout.Token);
        var body = Encoding.UTF8.GetString(await HttpBodyReader.ReadCappedBodyAsync(bodyStream, timeout.Token));
        using var doc = JsonDocument.Parse(body);
        var root = doc.RootElement;
        // 审查 L-2:信封字段类型不假设——errcode 非 JSON 字符串时按异常信封处理,
        // 不再让 GetString() 抛 InvalidOperationException 裸 500
        if (root.TryGetProperty("errcode", out var err)
            && (err.ValueKind != JsonValueKind.String || err.GetString() != "ok"))
        {
            throw new InvalidOperationException("老 BI 接口返回异常信封(errcode)");
        }

        // datas.list 是内嵌 JSON 字符串,需二次解析;缺失或类型不符回 502 而非裸 KeyNotFound
        if (!root.TryGetProperty("datas", out var datas)
            || !datas.TryGetProperty("list", out var listElement)
            || listElement.ValueKind != JsonValueKind.String)
        {
            throw new InvalidOperationException("老 BI 接口响应缺少 datas.list");
        }

        // 审查 XS-PERF-11:Utf8JsonReader 流式枚举,取满 MaxRows 即 break——
        // 原实现先全量反序列化 List<RawRow> 再 Take,上游大列表时内存峰值可达数十 MB
        return ParseRowsCapped(listElement.GetString() ?? "[]", MaxRows);
    }

    /// <summary>流式解析 datas.list 内嵌 JSON 数组,累计 maxRows 行即停止(不物化剩余元素)。</summary>
    private static List<PowerAlarmRow> ParseRowsCapped(string json, int maxRows)
    {
        var result = new List<PowerAlarmRow>(maxRows);
        var reader = new Utf8JsonReader(
            Encoding.UTF8.GetBytes(json),
            new JsonReaderOptions { AllowTrailingCommas = true });
        if (!reader.Read() || reader.TokenType != JsonTokenType.StartArray)
        {
            throw new InvalidOperationException("老 BI 接口 datas.list 不是 JSON 数组");
        }

        while (reader.Read())
        {
            if (reader.TokenType == JsonTokenType.EndArray)
            {
                break;
            }

            var row = JsonSerializer.Deserialize<RawRow>(ref reader);
            if (row is null)
            {
                continue;
            }

            result.Add(new PowerAlarmRow(row.StationName ?? "", row.ChannelName ?? "", row.DeviceName ?? "", row.LogTime ?? ""));
            if (result.Count >= maxRows)
            {
                break;
            }
        }

        return result;
    }

    private sealed class RawRow
    {
        public string? StationName { get; init; }
        public string? ChannelName { get; init; }
        public string? DeviceName { get; init; }
        public string? LogTime { get; init; }
    }
}
