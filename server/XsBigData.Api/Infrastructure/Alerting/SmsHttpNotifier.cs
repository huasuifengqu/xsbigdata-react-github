using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Features.Settings;

namespace XsBigData.Api.Infrastructure.Alerting;

/// <summary>
/// 通知渠道抽象:同一告警事件逐渠道分发(短信/站内信/SignalR/Webhook…),实现注册进 DI 即可接入。
/// </summary>
public interface IAlertNotifier
{
    /// <summary>渠道标识(日志/排障用)。</summary>
    string Channel { get; }

    /// <summary>
    /// 发送一条通知。未启用/未配置返回 Skipped(调用方落库该状态);
    /// 失败不重试——短信风暴风险大于单条丢失,告警列表可查后人工补发。
    /// </summary>
    Task<AlertSendResult> SendAsync(string content, CancellationToken ct);
}

/// <summary>单渠道发送结果:State 直接携带通知状态枚举,Error 为失败/跳过原因(落 alert_events.notify_error)。</summary>
public sealed record AlertSendResult(AlertNotifyState State, string? Error = null)
{
    public static AlertSendResult Sent() => new(AlertNotifyState.Sent);

    public static AlertSendResult Fail(string error) => new(AlertNotifyState.Failed, error);

    public static AlertSendResult Skipped(string reason) => new(AlertNotifyState.Skipped, reason);
}

/// <summary>
/// 通用 HTTP 短信网关适配器:把服务商三要素(URL/请求体模板/鉴权头)全部交给配置,
/// 兼容多数国内短信服务商。发送结果只有「全部接收人成功 = Sent」,否则逐人记录失败原因。
/// </summary>
public sealed class SmsHttpNotifier(
    IHttpClientFactory httpFactory,
    IOptions<AlertingOptions> options,
    ILogger<SmsHttpNotifier> logger) : IAlertNotifier
{
    public const string HttpClientName = "sms-gateway";

    /// <summary>请求体/URL 模板中的占位符(单大括号,与配置书写习惯一致)。</summary>
    private static readonly Regex PlaceholderRegex = new(@"\{(phone|content)\}", RegexOptions.Compiled);

    public string Channel => "sms";

    public async Task<AlertSendResult> SendAsync(string content, CancellationToken ct)
    {
        var sms = options.Value.Sms;
        if (!sms.Enabled)
        {
            return AlertSendResult.Skipped("短信渠道未启用");
        }

        if (string.IsNullOrWhiteSpace(sms.GatewayUrl))
        {
            return AlertSendResult.Skipped("未配置短信网关地址");
        }

        if (sms.Recipients.Count == 0)
        {
            return AlertSendResult.Skipped("未配置接收手机号");
        }

        if (string.IsNullOrWhiteSpace(sms.BodyTemplate))
        {
            return AlertSendResult.Skipped("未配置请求体模板");
        }

        var client = httpFactory.CreateClient(HttpClientName);
        var isJson = sms.ContentType.Contains("json", StringComparison.OrdinalIgnoreCase);
        var isGet = string.Equals(sms.Method, "GET", StringComparison.OrdinalIgnoreCase);
        // 审查 N-29(2026-09-09):逐人串行 → 受限并行(MaxDOP=4,网关并发能力未知取温和值);
        // HttpClient 线程安全,错误清单换并发容器
        var errors = new ConcurrentQueue<string>();

        await Parallel.ForEachAsync(sms.Recipients,
            new ParallelOptions { MaxDegreeOfParallelism = 4, CancellationToken = ct },
            async (phone, token) =>
        {
            try
            {
                // GET 时占位符内嵌 URL query,值必须 UrlEncode(JSON 转义只用于请求体)
                var url = Render(sms.GatewayUrl, phone, content, escapeJson: !isGet, urlEncode: isGet);
                // 安全审查 L-11(2026-10-07):与其余外呼点(电力 BI/农联网/农机令牌)对齐的保留网段断言——
                // 直写 system_settings 把网关地址换成私网/云元数据时,出站前统一拦下。断言是纯 host
                // 字符串校验,query 里渲染的 {content} 值不影响判定;命中即抛,经下方 catch 收敛为
                // 渠道失败并留痕 notify_error,请求不会发出(同程序集 internal,直接复用实现)
                SettingEndpoints.AssertNotReservedHost(url);
                using var request = new HttpRequestMessage(new HttpMethod(sms.Method.ToUpperInvariant()), url);
                foreach (var (name, value) in sms.Headers)
                {
                    // 补充报告 C9:TryAddWithoutValidation 跳过校验,含 CRLF 的配置值可造成请求头注入
                    if (HasControlChar(name) || HasControlChar(value))
                    {
                        logger.LogWarning("短信渠道配置的鉴权头 {Name} 含非法控制字符,已跳过", MaskPhone(name));
                        continue;
                    }

                    request.Headers.TryAddWithoutValidation(name, value);
                }

                if (!isGet)
                {
                    var body = Render(sms.BodyTemplate!, phone, content, escapeJson: isJson, urlEncode: !isJson);
                    request.Content = new StringContent(body, Encoding.UTF8, sms.ContentType);
                }

                // 超时走链接 CTS,避免为单渠道调整共享 HttpClient 的全局 Timeout
                using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(token);
                timeoutCts.CancelAfter(TimeSpan.FromSeconds(sms.TimeoutSeconds));
                // 审查修复 2026-10-07 Q-1:加 ResponseHeadersRead 头到即返,响应体由下方流式限长读取——
                // 默认 ResponseContentRead 返回时响应体已整体缓冲,限长读取形同虚设
                using var response = await client.SendAsync(
                    request, HttpCompletionOption.ResponseHeadersRead, timeoutCts.Token);
                // 审查 L-8:响应体流式读取 + 与通用代理同款大小上限,所有外部 HTTP 调用统一设防,
                // 避免防护随调用点漂移(网关异常回超大响应体不再整体进内存)
                await using var respStream = await response.Content.ReadAsStreamAsync(timeoutCts.Token);
                var respBody = System.Text.Encoding.UTF8.GetString(
                    await HttpBodyReader.ReadCappedBodyAsync(respStream, timeoutCts.Token));

                var ok = response.IsSuccessStatusCode
                    && (string.IsNullOrWhiteSpace(sms.SuccessContains)
                        || respBody.Contains(sms.SuccessContains, StringComparison.OrdinalIgnoreCase));
                if (ok)
                {
                    return;
                }

                var error = $"HTTP {(int)response.StatusCode},响应:{Truncate(respBody)}";
                logger.LogWarning("短信发送失败({Phone}):{Error}", MaskPhone(phone), error);
                errors.Enqueue($"{MaskPhone(phone)}: {error}");
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested && !token.IsCancellationRequested)
            {
                logger.LogWarning("短信发送超时({Phone})", MaskPhone(phone));
                errors.Enqueue($"{MaskPhone(phone)}: 请求超时({sms.TimeoutSeconds}s)");
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "短信发送异常({Phone})", MaskPhone(phone));
                errors.Enqueue($"{MaskPhone(phone)}: {ex.Message}");
            }
        });

        return errors.IsEmpty ? AlertSendResult.Sent() : AlertSendResult.Fail(string.Join("; ", errors));
    }

    /// <summary>替换模板中的 {phone}/{content} 占位符;JSON 上下文做 JSON 字符串转义,URL/form 上下文做 UrlEncode。</summary>
    private static string Render(string template, string phone, string content, bool escapeJson, bool urlEncode)
    {
        return PlaceholderRegex.Replace(template, match =>
        {
            var raw = match.Value == "{phone}" ? phone : content;
            return urlEncode ? Uri.EscapeDataString(raw)
                : escapeJson ? JsonEncodedText.Encode(raw).ToString()
                : raw;
        });
    }

    /// <summary>日志中脱敏手机号(138****1234)。</summary>
    private static string MaskPhone(string phone) =>
        phone.Length >= 7 ? phone[..3] + "****" + phone[^4..] : "****";

    // 特性利用审查 #16(2026-09-10):控制字符判定改区间扫描(IndexOfAnyInRange,向量化),
    // 语义不变:c < 空格(\\u0000-\\u001F)或 DEL(\\u007F)
    /// <summary>HTTP 头值不允许出现的控制字符(CR/LF/NUL 等)。</summary>
    private static bool HasControlChar(string text) =>
        text.AsSpan().IndexOfAnyInRange('\u0000', '\u001f') >= 0
        || text.Contains('\u007f');

    private static string Truncate(string text) => text.Length <= 200 ? text : text[..200] + "…";
}
