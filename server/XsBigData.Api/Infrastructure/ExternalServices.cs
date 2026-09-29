namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 外部服务共享常量(A-P2-15):HttpClient 名称此前在 Program.cs 与 SettingEndpoints.cs
/// 两处硬编码为 "external-proxy",提为共享常量避免漂移。
/// </summary>
public static class ExternalServices
{
    /// <summary>外部服务代理专用 HttpClient 名称(注册于 Program.cs;消费于 SettingEndpoints.ProxyAsync 与 WeatherEndpoints)。</summary>
    public const string ProxyHttpClientName = "external-proxy";
}
