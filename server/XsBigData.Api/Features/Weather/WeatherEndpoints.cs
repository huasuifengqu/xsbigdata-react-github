using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Caching.Memory;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Features.Weather;

/// <summary>
/// 大屏左上角天气(老版 9927 页眉挂 i.tianqi.com 的 HTTP iframe):改走 Open-Meteo 免费接口
/// (HTTPS、免密钥、JSON),后端代理 + 30 分钟缓存——前端不直连第三方,天气源不进 CSP 白名单。
/// 上游失败时回退返回过期缓存:天气不是关键数据,大屏宁可显示旧值也不弹报错。
/// </summary>
public static class WeatherEndpoints
{
    /// <summary>观测点经纬度:锡山(老版天气 py=xishan 同城),固定坐标不随用户变化。</summary>
    private const double Latitude = 31.588;
    private const double Longitude = 120.362;

    private static readonly TimeSpan CacheTtl = TimeSpan.FromMinutes(30);

    /// <summary>IMemoryCache 键。</summary>
    private const string CacheKey = "weather:current";

    /// <summary>最后已知值:上游失败时回退(宁旧值不报错)。IMemoryCache 过期条目不可读,另存一份单点兜底。</summary>
    // 安全审查 P5(2026-09-12):跨请求静态可变引用标注 volatile,读写语义显式化
    private static volatile WeatherRow? _lastKnown;

    /// <summary>天气现况(已折算成中文文案,前端直接渲染)。</summary>
    public sealed record WeatherRow(
        string City,
        string Text,
        double Temperature,
        int Humidity,
        string Wind);

    public static IEndpointRouteBuilder MapWeatherEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/weather")
            .MapGet("/", CurrentAsync)
            .RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<WeatherRow>();
        return app;
    }

    private static async Task<IResult> CurrentAsync(
        IMemoryCache cache, IHttpClientFactory httpClientFactory, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        // 审查 N-8(2026-09-09):TTL 缓存交 IMemoryCache——原手写 SemaphoreSlim + 静态字段 +
        // DateTimeOffset.Now 判过期(A-4 双检)整段删除,命中判断/过期管理都是 IMemoryCache 的本职。
        // 上游失败回退最后已知值:过期条目 IMemoryCache 不可读,以 _lastKnown 单点兜底。
        if (cache.TryGetValue(CacheKey, out WeatherRow? hit) && hit is not null)
        {
            return Results.Ok(ApiResponse<WeatherRow>.Ok(hit));
        }

        try
        {
            var fresh = await FetchAsync(httpClientFactory.CreateClient(ExternalServices.ProxyHttpClientName), ct);
            cache.Set(CacheKey, fresh, CacheTtl);
            _lastKnown = fresh;
            return Results.Ok(ApiResponse<WeatherRow>.Ok(fresh));
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw; // 客户端断开,交由框架处理
        }
        catch (Exception ex)
        {
            // 审查 L-1:上游/DNS/解析细节只进服务端日志,客户端一律固定文案
            loggerFactory.CreateLogger(typeof(WeatherEndpoints))
                .LogWarning(ex, "天气源请求失败");
            if (_lastKnown is { } stale)
            {
                return Results.Ok(ApiResponse<WeatherRow>.Ok(stale));
            }
            return Results.Json(ApiResponse<WeatherRow>.Fail("天气服务暂不可用,请稍后重试"),
                statusCode: StatusCodes.Status502BadGateway);
        }
    }

    private static async Task<WeatherRow> FetchAsync(HttpClient client, CancellationToken ct)
    {
        // 纬度/经度固定用小数点:URL 不随服务器区域文化的十进制符号漂移(须整体一个插值串,拼接会破坏 Create 的 handler 重载)
        var url = string.Create(CultureInfo.InvariantCulture,
            $"https://api.open-meteo.com/v1/forecast?latitude={Latitude}&longitude={Longitude}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m&timezone=Asia%2FShanghai");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(10));
        // 审查修复 2026-10-07 Q-1:GetAsync 便捷重载默认 ResponseContentRead 全量缓冲后返回,
        // 改 SendAsync + ResponseHeadersRead 头到即返,ReadFromJsonAsync 直接从网络流反序列化
        // (Content 流总是被完整读取,using 随 response 释放兜底)
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        response.EnsureSuccessStatusCode();
        var payload = await response.Content
            .ReadFromJsonAsync<OpenMeteoResponse>(cancellationToken: timeout.Token);
        var current = payload?.Current
            ?? throw new InvalidOperationException("Open-Meteo 响应缺少 current 节点");
        return new WeatherRow(
            City: "锡山区",
            Text: DescribeWeatherCode(current.WeatherCode),
            Temperature: Math.Round(current.Temperature, 1),
            Humidity: current.Humidity,
            Wind: DescribeWind(current.WindDirection, current.WindSpeed));
    }

    /// <summary>WMO 天气现象代码 → 中文文案。</summary>
    private static string DescribeWeatherCode(int code) => code switch {
        0 => "晴",
        1 => "晴间多云",
        2 => "多云",
        3 => "阴",
        45 or 48 => "雾",
        51 => "轻毛毛雨",
        53 => "毛毛雨",
        55 => "浓毛毛雨",
        56 or 57 => "冻毛毛雨",
        61 => "小雨",
        63 => "中雨",
        65 => "大雨",
        66 or 67 => "冻雨",
        71 => "小雪",
        73 => "中雪",
        75 => "大雪",
        77 => "雪粒",
        80 => "小阵雨",
        81 => "阵雨",
        82 => "强阵雨",
        85 or 86 => "阵雪",
        95 => "雷阵雨",
        96 or 99 => "雷阵雨伴冰雹",
        _ => "未知",
    };

    /// <summary>风向角度 → 八方位文案 + 蒲福风级。</summary>
    private static string DescribeWind(int degrees, double speedMs)
    {
        string[] dirs = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"];
        var dir = dirs[(int)Math.Round((degrees % 360 + 360) % 360 / 45.0) % 8];
        return $"{dir}风{BeaufortScale(speedMs)}级";
    }

    private static int BeaufortScale(double ms) => ms switch {
        < 0.3 => 0,
        < 1.6 => 1,
        < 3.4 => 2,
        < 5.5 => 3,
        < 8.0 => 4,
        < 10.8 => 5,
        < 13.9 => 6,
        < 17.2 => 7,
        < 20.8 => 8,
        < 24.5 => 9,
        < 28.5 => 10,
        < 32.7 => 11,
        _ => 12,
    };

    private sealed class OpenMeteoResponse
    {
        [JsonPropertyName("current")]
        public OpenMeteoCurrent? Current { get; init; }
    }

    private sealed class OpenMeteoCurrent
    {
        [JsonPropertyName("temperature_2m")]
        public double Temperature { get; init; }

        [JsonPropertyName("relative_humidity_2m")]
        public int Humidity { get; init; }

        [JsonPropertyName("weather_code")]
        public int WeatherCode { get; init; }

        [JsonPropertyName("wind_speed_10m")]
        public double WindSpeed { get; init; }

        [JsonPropertyName("wind_direction_10m")]
        public int WindDirection { get; init; }
    }
}
