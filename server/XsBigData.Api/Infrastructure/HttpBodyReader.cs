namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 外部 HTTP 响应体限长读取助手(审查修复 2026-10-07 Q-4:自 Features/Settings/SettingEndpoints
/// 下沉 Infrastructure,消除 SmsHttpNotifier 等 Infrastructure 成员反向引用 Features 层的分层倒置;
/// 方法语义、上限值、超限异常行为与原实现完全一致)。
/// </summary>
public static class HttpBodyReader
{
    /// <summary>响应体大小上限(字节):防慢速大响应被整体读入内存造成资源型 DoS。</summary>
    internal const int MaxResponseBytes = 8 * 1024 * 1024;

    /// <summary>
    /// 流式读取响应体并强制大小上限(A-P2-7:从通用代理拆出),超限抛出供调用方转 502。
    /// 注意:限长防护生效的前提是调用方以 HttpCompletionOption.ResponseHeadersRead 发请求
    /// (默认 ResponseContentRead 返回时响应体已整体缓冲,此处限长形同虚设,见审查修复 Q-1)。
    /// </summary>
    internal static async Task<byte[]> ReadCappedBodyAsync(Stream bodyStream, CancellationToken ct)
    {
        var totalBytes = 0;
        using var bodyBuffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await bodyStream.ReadAsync(chunk, ct)) > 0)
        {
            totalBytes += read;
            if (totalBytes > MaxResponseBytes)
            {
                throw new InvalidOperationException($"响应体超过 {MaxResponseBytes} 字节上限");
            }

            await bodyBuffer.WriteAsync(chunk.AsMemory(0, read), ct);
        }

        return bodyBuffer.ToArray();
    }
}
