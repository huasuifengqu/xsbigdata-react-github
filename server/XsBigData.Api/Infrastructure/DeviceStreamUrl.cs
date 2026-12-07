namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 设备拉流地址校验(安全审查 L-7,2026-09-10):摄像机 VideoUrl 此前无 scheme 白名单。
/// 注:javascript: 伪协议在 &lt;video&gt;/hls.js 中本就不执行(当前不可利用),本校验属
/// 纵深防御——拒绝明显非拉流协议的垃圾数据入库,并防止未来前端形态变化引入可执行上下文。
/// </summary>
public static class DeviceStreamUrl
{
    private static readonly string[] AllowedSchemes = ["rtsp", "rtsps", "http", "https", "ws", "wss"];

    /// <summary>返回错误文案,null 表示通过(含"未配置")。</summary>
    public static string? Validate(string? url)
    {
        if (url is null)
        {
            return null;
        }

        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || !AllowedSchemes.Contains(uri.Scheme))
        {
            return $"拉流地址无效:{url}(仅支持 {string.Join("/", AllowedSchemes)})";
        }

        return null;
    }
}
