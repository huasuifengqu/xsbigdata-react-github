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
/// 审查修复 2026-12-10 P2-1:发送粒度从"整条事件一次发全部收件人"改为"按收件人单发",
/// 结果从"成功/失败"二值改为可重试/永久/未知三分类——任务表按 (事件, 渠道, 收件人) 落行,
/// 部分收件人失败时只重发失败的那几个,不再整条重发。
/// </summary>
public interface IAlertNotifier
{
    /// <summary>渠道标识(任务去重键的组成部分;日志/排障用)。</summary>
    string Channel { get; }

    /// <summary>
    /// 本渠道的收件人清单(渠道未启用/未配置时为空)。任务在事件提交时按此清单逐人落行,
    /// 空清单时事件级通知状态直接记 Skipped(与既有"渠道未启用即跳过"口径一致)。
    /// </summary>
    IReadOnlyList<string> Recipients { get; }

    /// <summary>网关确认会按任务标识去重时，才允许在租约到期后补发。</summary>
    bool SupportsIdempotency => false;

    /// <summary>
    /// 向单个收件人发送一条通知。<paramref name="idempotencyKey"/> 是稳定的请求标识
    /// (任务创建时派生),网关支持幂等时随请求下发,让"结果未知"的任务重发时能被网关侧去重。
    /// </summary>
    Task<AlertSendResult> SendAsync(string content, string recipient, string idempotencyKey, CancellationToken ct);
}

/// <summary>
/// 单次发送的结果分类(审查修复 2026-12-10 P2-1)。三分类是防漏发与防重复的关键:
/// 可重试失败才重排,永久失败不再重发,结果未知不自动重发(盲目重发即重复短信)。
/// </summary>
public enum AlertSendOutcome
{
    /// <summary>发送成功。</summary>
    Sent = 0,

    /// <summary>可重试失败(网络异常/超时/5xx):按退避重排,达上限转永久失败。</summary>
    Retryable = 1,

    /// <summary>永久失败(4xx/配置错误/被网关明确拒绝):不再重发,人工介入。</summary>
    Permanent = 2,

    /// <summary>结果未知(请求已发出但未拿到确定答复):不自动重发,避免重复发送。</summary>
    Unknown = 3,
}

/// <summary>单次发送结果:Outcome 决定任务终态,Error 为原因(落任务 last_error)。</summary>
public sealed record AlertSendResult(AlertSendOutcome Outcome, string? Error = null)
{
    public static AlertSendResult Sent() => new(AlertSendOutcome.Sent);

    public static AlertSendResult Retryable(string error) => new(AlertSendOutcome.Retryable, error);

    public static AlertSendResult Permanent(string error) => new(AlertSendOutcome.Permanent, error);

    public static AlertSendResult Unknown(string error) => new(AlertSendOutcome.Unknown, error);
}

/// <summary>
/// 通用 HTTP 短信网关适配器:把服务商三要素(URL/请求体模板/鉴权头)全部交给配置,
/// 兼容多数国内短信服务商。
/// 审查修复 2026-12-10 P2-1:改为按收件人单发;HTTP 结果按三分类映射
/// (5xx/网络/超时 = 可重试,4xx = 永久,请求已发出但响应不可判 = 未知)。
/// </summary>
public sealed class SmsHttpNotifier(
    IHttpClientFactory httpFactory,
    IOptions<AlertingOptions> options,
    ILogger<SmsHttpNotifier> logger) : IAlertNotifier
{
    public const string HttpClientName = "sms-gateway";

    /// <summary>请求体/URL 模板中的占位符(单大括号,与配置书写习惯一致)。</summary>
    private static readonly Regex PlaceholderRegex =
        new(@"\{(phone|content|idempotencyKey)\}", RegexOptions.Compiled);

    public string Channel => "sms";

    public bool SupportsIdempotency => !string.IsNullOrWhiteSpace(options.Value.Sms.IdempotencyHeader);

    /// <summary>渠道可用时的收件人清单;未启用/缺网关/缺模板/无接收人时为空(任务不落行,事件记 Skipped)。</summary>
    public IReadOnlyList<string> Recipients
    {
        get
        {
            var sms = options.Value.Sms;
            return sms.Enabled
                && !string.IsNullOrWhiteSpace(sms.GatewayUrl)
                && !string.IsNullOrWhiteSpace(sms.BodyTemplate)
                && sms.Recipients.Count > 0
                    ? sms.Recipients.Distinct(StringComparer.Ordinal).ToArray()
                    : [];
        }
    }

    public async Task<AlertSendResult> SendAsync(
        string content, string recipient, string idempotencyKey, CancellationToken ct)
    {
        var sms = options.Value.Sms;
        if (!sms.Enabled)
        {
            return AlertSendResult.Permanent("短信渠道未启用");
        }

        if (string.IsNullOrWhiteSpace(sms.GatewayUrl))
        {
            return AlertSendResult.Permanent("未配置短信网关地址");
        }

        if (string.IsNullOrWhiteSpace(sms.BodyTemplate))
        {
            return AlertSendResult.Permanent("未配置请求体模板");
        }

        var client = httpFactory.CreateClient(HttpClientName);
        var isJson = sms.ContentType.Contains("json", StringComparison.OrdinalIgnoreCase);
        var isGet = string.Equals(sms.Method, "GET", StringComparison.OrdinalIgnoreCase);

        try
        {
            // GET 时占位符内嵌 URL query,值必须 UrlEncode(JSON 转义只用于请求体)
            var url = Render(sms.GatewayUrl, recipient, content, idempotencyKey, escapeJson: !isGet, urlEncode: isGet);
            // 安全审查 L-11(2026-10-07):与其余外呼点(电力 BI/农联网/农机令牌)对齐的保留网段断言——
            // 直写 system_settings 把网关地址换成私网/云元数据时,出站前统一拦下。断言是纯 host
            // 字符串校验,query 里渲染的 {content} 值不影响判定;命中即抛,经下方 catch 收敛为
            // 渠道失败并留痕,请求不会发出(同程序集 internal,直接复用实现)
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

            // 幂等标识:网关支持时按配置的头名下发,重发时网关侧可据此去重
            if (SupportsIdempotency)
            {
                request.Headers.TryAddWithoutValidation(sms.IdempotencyHeader!, idempotencyKey);
            }

            if (!isGet)
            {
                var body = Render(sms.BodyTemplate!, recipient, content, idempotencyKey, escapeJson: isJson, urlEncode: !isJson);
                request.Content = new StringContent(body, Encoding.UTF8, sms.ContentType);
            }

            // 超时走链接 CTS,避免为单渠道调整共享 HttpClient 的全局 Timeout
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(sms.TimeoutSeconds));
            // 审查修复 2026-10-07 Q-1:加 ResponseHeadersRead 头到即返,响应体由下方流式限长读取——
            // 默认 ResponseContentRead 返回时响应体已整体缓冲,限长读取形同虚设
            using var response = await client.SendAsync(
                request, HttpCompletionOption.ResponseHeadersRead, timeoutCts.Token);
            // 审查 L-8:响应体流式读取 + 与通用代理同款大小上限,所有外部 HTTP 调用统一设防,
            // 避免防护随调用点漂移(网关异常回超大响应体不再整体进内存)
            await using var respStream = await response.Content.ReadAsStreamAsync(timeoutCts.Token);
            var respBody = Encoding.UTF8.GetString(
                await HttpBodyReader.ReadCappedBodyAsync(respStream, timeoutCts.Token));

            if (response.IsSuccessStatusCode
                && (string.IsNullOrWhiteSpace(sms.SuccessContains)
                    || respBody.Contains(sms.SuccessContains, StringComparison.OrdinalIgnoreCase)))
            {
                return AlertSendResult.Sent();
            }

            var error = $"HTTP {(int)response.StatusCode},响应:{Truncate(respBody)}";
            logger.LogWarning("短信发送失败({Phone}):{Error}", MaskPhone(recipient), error);
            // 4xx = 请求本身有问题(鉴权/参数/号码),重发不会变好 → 永久失败
            // 5xx/429 = 网关侧暂时不可用 → 可重试
            return (int)response.StatusCode is >= 400 and < 500 && response.StatusCode != System.Net.HttpStatusCode.TooManyRequests
                ? AlertSendResult.Permanent(error)
                : AlertSendResult.Retryable(error);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // 调用方取消(停机/评估中止):任务未被领取方确认,交由租约过期回收
            throw;
        }
        catch (OperationCanceledException)
        {
            // 单次请求超时:请求已发出,网关可能已受理 → 结果未知,不自动重发
            logger.LogWarning("短信发送超时({Phone}),结果未知", MaskPhone(recipient));
            return AlertSendResult.Unknown($"请求超时({sms.TimeoutSeconds}s),网关可能已受理");
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException)
        {
            // 连接层失败:请求大概率未送达网关 → 可重试
            logger.LogWarning(ex, "短信发送网络异常({Phone})", MaskPhone(recipient));
            return AlertSendResult.Retryable(ex.Message);
        }
        catch (Exception ex)
        {
            // 其余异常(含保留网段断言):配置/环境问题,重发不会变好 → 永久失败
            logger.LogWarning(ex, "短信发送异常({Phone})", MaskPhone(recipient));
            return AlertSendResult.Permanent(ex.Message);
        }
    }

    /// <summary>替换模板中的 {phone}/{content}/{idempotencyKey} 占位符;JSON 上下文做 JSON 字符串转义,URL/form 上下文做 UrlEncode。</summary>
    private static string Render(
        string template, string phone, string content, string idempotencyKey, bool escapeJson, bool urlEncode)
    {
        return PlaceholderRegex.Replace(template, match =>
        {
            var raw = match.Value switch
            {
                "{phone}" => phone,
                "{content}" => content,
                _ => idempotencyKey,
            };
            return urlEncode ? Uri.EscapeDataString(raw)
                : escapeJson ? JsonEncodedText.Encode(raw).ToString()
                : raw;
        });
    }

    /// <summary>日志中脱敏手机号(138****1234)。</summary>
    private static string MaskPhone(string phone) =>
        phone.Length >= 7 ? phone[..3] + "****" + phone[^4..] : "****";

    // 特性利用审查 #16(2026-09-10):控制字符判定改区间扫描(IndexOfAnyInRange,向量化),
    // 语义不变:c < 空格(\u0000-\u001F)或 DEL(\u007F)
    /// <summary>HTTP 头值不允许出现的控制字符(CR/LF/NUL 等)。</summary>
    private static bool HasControlChar(string text) =>
        text.AsSpan().IndexOfAnyInRange('\u0000', '\u001f') >= 0
        || text.Contains('\u007f');

    private static string Truncate(string text) => text.Length <= 200 ? text : text[..200] + "…";
}
