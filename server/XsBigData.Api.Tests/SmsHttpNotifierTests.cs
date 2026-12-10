using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;
using XsBigData.Api.Infrastructure.Alerting;

namespace XsBigData.Api.Tests;

/// <summary>
/// HTTP 短信网关适配器桩测(覆盖率批次 S3):未启用/未配置的降级臂、成功/失败/业务码/超时臂、
/// JSON/form/GET 三种模板渲染与控制字符头过滤。真实短信通道腿列不测清单——只测到桩边界,
/// 出站请求由 HttpMessageHandler 桩进程内回包。单例共享网关配置经 IOptions 注入。
/// 审查修复 2026-12-10 P2-1:改为按收件人单发,结果按可重试/永久/未知三分类;
/// 断言从 AlertNotifyState 二值改为 AlertSendOutcome 三分类。
/// </summary>
public class SmsHttpNotifierTests
{
    private const string Phone = "13800001234";

    private static SmsHttpNotifier NewNotifier(SmsGatewayOptions sms, Func<HttpRequestMessage, HttpResponseMessage>? respond = null) =>
        new(new StubFactory(req => respond?.Invoke(req) ?? StubJson(200, "OK")),
            Options.Create(new AlertingOptions { Sms = sms }),
            NullLogger<SmsHttpNotifier>.Instance);

    private static SmsGatewayOptions EnabledSms(
        string? gatewayUrl = "https://sms-gw.example.com/send",
        string? bodyTemplate = "{\"mobile\":\"{phone}\",\"content\":\"{content}\"}",
        List<string>? recipients = null) =>
        new()
        {
            Enabled = true,
            GatewayUrl = gatewayUrl,
            BodyTemplate = bodyTemplate,
            Recipients = recipients ?? [Phone],
        };

    [Fact]
    public async Task 未启用_不发起请求_收件人清单为空()
    {
        var sms = EnabledSms();
        sms.Enabled = false;
        var notifier = NewNotifier(sms, _ => throw new AssertionError("未启用不应出站"));

        Assert.Empty(notifier.Recipients);
        var result = await notifier.SendAsync("告警内容", Phone, "key-1", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Permanent, result.Outcome);
        Assert.Contains("未启用", result.Error);
    }

    [Theory]
    [InlineData(null, "t", "网关地址")]
    [InlineData("https://gw.example.com", null, "请求体模板")]
    public async Task 配置缺失_按缺项降级_收件人清单为空(string? gatewayUrl, string? bodyTemplate, string expectKeyword)
    {
        var sms = EnabledSms(gatewayUrl: gatewayUrl, bodyTemplate: bodyTemplate);
        var notifier = NewNotifier(sms, _ => throw new AssertionError("配置缺失不应出站"));

        Assert.Empty(notifier.Recipients);
        var result = await notifier.SendAsync("告警内容", Phone, "key-1", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Permanent, result.Outcome);
        Assert.Contains(expectKeyword, result.Error);
    }

    [Fact]
    public async Task 未配置接收人_收件人清单为空()
    {
        var sms = EnabledSms();
        sms.Recipients = [];

        Assert.Empty(NewNotifier(sms).Recipients);
    }

    [Fact]
    public async Task POST_JSON模板_成功回Sent_占位符按JSON转义()
    {
        string? capturedBody = null;
        string? capturedContentType = null;
        var sms = EnabledSms();

        var result = await NewNotifier(sms, req =>
        {
            capturedBody = req.Content is null ? null : req.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            capturedContentType = req.Content?.Headers.ContentType?.MediaType;
            return StubJson(200, "success");
        }).SendAsync("water \"level\"", Phone, "key-1", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Sent, result.Outcome);
        Assert.Equal("application/json", capturedContentType);
        Assert.NotNull(capturedBody);
        // JSON 转义的行为断言:请求体是合法 JSON,且 content 按值回读与原文一致(引号等特殊字符不破坏结构)
        using var doc = System.Text.Json.JsonDocument.Parse(capturedBody);
        Assert.Equal(Phone, doc.RootElement.GetProperty("mobile").GetString());
        Assert.Equal("water \"level\"", doc.RootElement.GetProperty("content").GetString());
    }

    [Fact]
    public async Task GET模板_占位符UrlEncode进查询串_无请求体()
    {
        string? capturedQuery = null;
        var sms = EnabledSms(
            gatewayUrl: "https://sms-gw.example.com/send?phone={phone}&msg={content}",
            bodyTemplate: "GET 请求不使用请求体,但配置闸要求模板非空",
            recipients: ["138 0000 1234"]);
        sms.Method = "GET";

        var result = await NewNotifier(sms, req =>
        {
            capturedQuery = req.RequestUri?.Query; // Query 保留转义形态(ToString 会解码展示)
            return StubJson(200, "OK");
        }).SendAsync("内容&特殊=字符", "138 0000 1234", "key-1", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Sent, result.Outcome);
        Assert.NotNull(capturedQuery);
        Assert.DoesNotContain(" ", capturedQuery); // UrlEncode 后空格不再裸露
        Assert.Contains("msg=" + Uri.EscapeDataString("内容&特殊=字符"), capturedQuery);
        Assert.Contains("phone=" + Uri.EscapeDataString("138 0000 1234"), capturedQuery);
    }

    [Fact]
    public async Task form模板_值UrlEncode()
    {
        string? capturedBody = null;
        var sms = EnabledSms(bodyTemplate: "phone={phone}&content={content}");
        sms.ContentType = "application/x-www-form-urlencoded";

        var result = await NewNotifier(sms, req =>
        {
            capturedBody = req.Content is null ? null : req.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            return StubJson(200, "OK");
        }).SendAsync("a=1&b=2", Phone, "key-1", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Sent, result.Outcome);
        Assert.Contains("content=" + Uri.EscapeDataString("a=1&b=2"), capturedBody);
    }

    /// <summary>5xx = 网关侧暂时不可用 → 可重试(审查修复 2026-12-10 P2-1 的三分类)。</summary>
    [Fact]
    public async Task 上游500_回可重试并带状态码()
    {
        var sms = EnabledSms();

        var result = await NewNotifier(sms, _ => StubJson(500, "boom"))
            .SendAsync("内容", Phone, "key-1", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Retryable, result.Outcome);
        Assert.Contains("HTTP 500", result.Error);
    }

    /// <summary>4xx = 请求本身有问题,重发不会变好 → 永久失败。</summary>
    [Fact]
    public async Task 上游400_回永久失败()
    {
        var sms = EnabledSms();

        var result = await NewNotifier(sms, _ => StubJson(400, "bad request"))
            .SendAsync("内容", Phone, "key-1", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Permanent, result.Outcome);
        Assert.Contains("HTTP 400", result.Error);
    }

    /// <summary>429 虽属 4xx 但语义是"稍后再试" → 可重试。</summary>
    [Fact]
    public async Task 上游429_回可重试()
    {
        var sms = EnabledSms();

        var result = await NewNotifier(sms, _ => StubJson(429, "too many"))
            .SendAsync("内容", Phone, "key-1", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Retryable, result.Outcome);
    }

    [Fact]
    public async Task HTTP200但业务码不匹配_SuccessContains判失败()
    {
        var sms = EnabledSms();
        sms.SuccessContains = "SUCCESS";

        var result = await NewNotifier(sms, _ => StubJson(200, "{\"code\":\"FAIL\"}"))
            .SendAsync("内容", Phone, "key-1", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Retryable, result.Outcome);
        Assert.Contains("HTTP 200", result.Error);
    }

    [Fact]
    public async Task 控制字符鉴权头_剔除后仍发送()
    {
        string? capturedHeader = null;
        var sms = EnabledSms();
        sms.Headers["X-Auth"] = "ok\r\nInjected: 1"; // CRLF 注入尝试

        var result = await NewNotifier(sms, req =>
        {
            capturedHeader = req.Headers.TryGetValues("X-Auth", out var v) ? string.Join(',', v) : null;
            return StubJson(200, "OK");
        }).SendAsync("内容", Phone, "key-1", CancellationToken.None);

        // 含控制字符的配置值被整头跳过(不中断发送),请求照常成功
        Assert.Equal(AlertSendOutcome.Sent, result.Outcome);
        Assert.Null(capturedHeader);
    }

    /// <summary>
    /// 超时 = 请求已发出、网关可能已受理 → 结果未知,不自动重发
    /// (审查修复 2026-12-10 P2-1:盲目重发即重复短信)。
    /// </summary>
    [Fact]
    public async Task 上游超时_回结果未知并注明超时时长()
    {
        var sms = EnabledSms();
        sms.TimeoutSeconds = 1;

        var result = await NewNotifier(sms, _ =>
        {
            // 桩无视取消令牌硬等 3s:链接 CTS 在 1s 处取消 HttpClient 的等待,命中超时臂
            Task.Delay(3000).Wait();
            return StubJson(200, "OK");
        }).SendAsync("内容", Phone, "key-1", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Unknown, result.Outcome);
        Assert.Contains("请求超时(1s)", result.Error);
    }

    /// <summary>幂等标识按配置的头名下发,重发时网关侧可据此去重。</summary>
    [Fact]
    public async Task 幂等标识_按配置头下发()
    {
        string? capturedKey = null;
        var sms = EnabledSms();
        sms.IdempotencyHeader = "X-Idempotency-Key";

        var result = await NewNotifier(sms, req =>
        {
            capturedKey = req.Headers.TryGetValues("X-Idempotency-Key", out var v) ? string.Join(',', v) : null;
            return StubJson(200, "OK");
        }).SendAsync("内容", Phone, "stable-key-abc", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Sent, result.Outcome);
        Assert.Equal("stable-key-abc", capturedKey);
    }

    /// <summary>未配幂等头时不下发(网关不支持就不添乱)。</summary>
    [Fact]
    public async Task 未配幂等头_不下发该头()
    {
        string? capturedKey = null;
        var sms = EnabledSms();

        var result = await NewNotifier(sms, req =>
        {
            capturedKey = req.Headers.TryGetValues("X-Idempotency-Key", out var v) ? string.Join(',', v) : null;
            return StubJson(200, "OK");
        }).SendAsync("内容", Phone, "stable-key-abc", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Sent, result.Outcome);
        Assert.Null(capturedKey);
    }

    /// <summary>按收件人单发:一次调用只发一个人,失败只影响这一条任务。</summary>
    [Fact]
    public async Task 按收件人单发_一次只发一人()
    {
        var sms = EnabledSms(recipients: ["13800001111", "13800002222"]);
        var notifier = NewNotifier(sms);

        Assert.Equal(2, notifier.Recipients.Count);

        var result = await notifier.SendAsync("内容", "13800002222", "key-2", CancellationToken.None);

        Assert.Equal(AlertSendOutcome.Sent, result.Outcome);
    }

    private static HttpResponseMessage StubJson(int status, string body) => new((HttpStatusCode)status)
    {
        Content = new StringContent(body, System.Text.Encoding.UTF8, "text/plain"),
    };

    /// <summary>断言不应到达的桩分支抛出的哨兵异常。</summary>
    private sealed class AssertionError(string message) : Exception(message);

    private sealed class StubFactory(Func<HttpRequestMessage, HttpResponseMessage> respond) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new StubHandler(respond), disposeHandler: false);
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(respond(request));
    }
}
