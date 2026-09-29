using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Infrastructure.Alerting;

namespace XsBigData.Api.Tests;

/// <summary>
/// HTTP 短信网关适配器桩测(覆盖率批次 S3):未启用/未配置的降级臂、成功/失败/业务码/超时臂、
/// JSON/form/GET 三种模板渲染与控制字符头过滤。真实短信通道腿列不测清单——只测到桩边界,
/// 出站请求由 HttpMessageHandler 桩进程内回包。单例共享网关配置经 IOptions 注入。
/// </summary>
public class SmsHttpNotifierTests
{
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
            Recipients = recipients ?? ["13800001234"],
        };

    [Fact]
    public async Task 未启用_降级Skipped不发起请求()
    {
        var sms = EnabledSms();
        sms.Enabled = false;

        var result = await NewNotifier(sms, _ => throw new AssertionError("未启用不应出站"))
            .SendAsync("告警内容", CancellationToken.None);

        Assert.Equal(AlertNotifyState.Skipped, result.State);
        Assert.Contains("未启用", result.Error);
    }

    [Theory]
    [InlineData(null, "t", new[] { "13800000000" }, "网关地址")]
    [InlineData("https://gw.example.com", null, new[] { "13800000000" }, "请求体模板")]
    public async Task 配置缺失_按缺项降级Skipped(string? gatewayUrl, string? bodyTemplate, string[] recipients, string expectKeyword)
    {
        var sms = EnabledSms(gatewayUrl: gatewayUrl, bodyTemplate: bodyTemplate, recipients: [.. recipients]);

        var result = await NewNotifier(sms, _ => throw new AssertionError("配置缺失不应出站"))
            .SendAsync("告警内容", CancellationToken.None);

        Assert.Equal(AlertNotifyState.Skipped, result.State);
        Assert.Contains(expectKeyword, result.Error);
    }

    [Fact]
    public async Task 未配置接收人_降级Skipped()
    {
        var sms = EnabledSms();
        sms.Recipients = [];

        var result = await NewNotifier(sms, _ => throw new AssertionError("无接收人不应出站"))
            .SendAsync("告警内容", CancellationToken.None);

        Assert.Equal(AlertNotifyState.Skipped, result.State);
        Assert.Contains("接收手机号", result.Error);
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
        }).SendAsync("water \"level\"", CancellationToken.None);

        Assert.Equal(AlertNotifyState.Sent, result.State);
        Assert.Equal("application/json", capturedContentType);
        Assert.NotNull(capturedBody);
        // JSON 转义的行为断言:请求体是合法 JSON,且 content 按值回读与原文一致(引号等特殊字符不破坏结构)
        using var doc = System.Text.Json.JsonDocument.Parse(capturedBody);
        Assert.Equal("13800001234", doc.RootElement.GetProperty("mobile").GetString());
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
        }).SendAsync("内容&特殊=字符", CancellationToken.None);

        Assert.Equal(AlertNotifyState.Sent, result.State);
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
        }).SendAsync("a=1&b=2", CancellationToken.None);

        Assert.Equal(AlertNotifyState.Sent, result.State);
        Assert.Contains("content=" + Uri.EscapeDataString("a=1&b=2"), capturedBody);
    }

    [Fact]
    public async Task 上游500_回Failed并带状态码与手机号脱敏()
    {
        var sms = EnabledSms(recipients: ["13811112222"]);

        var result = await NewNotifier(sms, _ => StubJson(500, "boom")).SendAsync("内容", CancellationToken.None);

        Assert.Equal(AlertNotifyState.Failed, result.State);
        Assert.Contains("HTTP 500", result.Error);
        Assert.Contains("138****2222", result.Error); // 日志/错误里的手机号脱敏
        Assert.DoesNotContain("13811112222", result.Error);
    }

    [Fact]
    public async Task HTTP200但业务码不匹配_SuccessContains判失败()
    {
        var sms = EnabledSms();
        sms.SuccessContains = "SUCCESS";

        var result = await NewNotifier(sms, _ => StubJson(200, "{\"code\":\"FAIL\"}"))
            .SendAsync("内容", CancellationToken.None);

        Assert.Equal(AlertNotifyState.Failed, result.State);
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
        }).SendAsync("内容", CancellationToken.None);

        // 含控制字符的配置值被整头跳过(不中断发送),请求照常成功
        Assert.Equal(AlertNotifyState.Sent, result.State);
        Assert.Null(capturedHeader);
    }

    [Fact]
    public async Task 上游超时_回Failed并注明超时时长()
    {
        var sms = EnabledSms();
        sms.TimeoutSeconds = 1;

        var result = await NewNotifier(sms, _ =>
        {
            // 桩无视取消令牌硬等 3s:链接 CTS 在 1s 处取消 HttpClient 的等待,命中超时臂
            Task.Delay(3000).Wait();
            return StubJson(200, "OK");
        }).SendAsync("内容", CancellationToken.None);

        Assert.Equal(AlertNotifyState.Failed, result.State);
        Assert.Contains("请求超时(1s)", result.Error);
    }

    [Fact]
    public async Task 多接收人_部分失败_整批Failed并聚合原因()
    {
        var sms = EnabledSms(recipients: ["13800001111", "13800002222"]);

        var result = await NewNotifier(sms, req =>
        {
            // POST JSON:按请求体里的手机号分流,一人成功一人失败
            var body = req.Content is null ? string.Empty : req.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            return body.Contains("13800002222") ? StubJson(502, "bad gateway") : StubJson(200, "OK");
        }).SendAsync("内容", CancellationToken.None);

        Assert.Equal(AlertNotifyState.Failed, result.State);
        Assert.Contains("138****2222", result.Error);
        Assert.Contains("HTTP 502", result.Error);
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
