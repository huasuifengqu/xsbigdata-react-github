using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;
using XsBigData.Api.Features.Settings;
using XsBigData.Api.Infrastructure.Alerting;

namespace XsBigData.Api.Tests;

/// <summary>
/// 联适农机令牌服务直测(覆盖率批次 S3):代登链路的信封解析/重定向/负缓存/缓存命中臂
/// 用 HttpMessageHandler 桩覆盖,不经端点也不出真实网络。负缓存为进程级静态,按凭据摘要隔离——
/// 每个用例使用独占凭据(唯一 baseUrl),互不命中对方的失败标记。
/// </summary>
public class MachineryTokenServiceTests
{
    [Fact]
    public async Task 代登成功_令牌到期扣除提前余量()
    {
        var expiresAt = DateTimeOffset.UtcNow.AddHours(24);
        var svc = NewService(_ => StubJson(200,
            "{\"code\":0,\"data\":{\"token\":\"tk-ok\",\"expiresAt\":" + expiresAt.ToUnixTimeMilliseconds() + "}}"));

        var (token, expiry) = await svc.GetTokenAsync("https://um-unit-a.example.com", "u", "p", CancellationToken.None);

        Assert.Equal("tk-ok", token);
        Assert.InRange(expiry, expiresAt.AddMinutes(-11), expiresAt.AddMinutes(-9)); // 24h - 10min 提前量
    }

    [Fact]
    public async Task 上游信封缺到期时间_回退一小时有效期()
    {
        var svc = NewService(_ => StubJson(200, "{\"code\":0,\"data\":{\"token\":\"tk-noexp\"}}"));

        var (_, expiry) = await svc.GetTokenAsync("https://um-unit-b.example.com", "u", "p", CancellationToken.None);

        var delta = expiry - DateTimeOffset.UtcNow;
        Assert.InRange(delta, TimeSpan.FromMinutes(59), TimeSpan.FromHours(1).Add(TimeSpan.FromSeconds(5)));
    }

    [Fact]
    public async Task 上游拒绝_异常文案固定且不携带上游原因()
    {
        var svc = NewService(_ => StubJson(200, "{\"code\":403,\"msg\":\"密码已过期\"}"));

        // 文案收口(2026-10-13):上游拒绝原因(密码已过期)只进日志,异常消息恒为固定文案
        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            svc.GetTokenAsync("https://um-unit-c.example.com", "u", "p", CancellationToken.None));
        Assert.Contains("登录失败", ex.Message);
        Assert.Contains("请检查配置", ex.Message);
        Assert.DoesNotContain("密码已过期", ex.Message);
    }

    [Fact]
    public async Task 上游响应非JSON_归一为业务文案()
    {
        var svc = NewService(_ => StubJson(200, "<html>gateway error</html>"));

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            svc.GetTokenAsync("https://um-unit-d.example.com", "u", "p", CancellationToken.None));
        Assert.Contains("不是有效 JSON", ex.Message);
    }

    [Fact]
    public async Task 上游返回重定向_按失败处理()
    {
        var svc = NewService(_ => new HttpResponseMessage(HttpStatusCode.Found));

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            svc.GetTokenAsync("https://um-unit-e.example.com", "u", "p", CancellationToken.None));
        Assert.Contains("重定向响应", ex.Message);
    }

    [Fact]
    public async Task 内网地址_出站前即拦截()
    {
        // 直写库换成私网地址的配置,使用侧兜底断言(审查 B9):不发起任何出站请求
        var svc = NewService(_ => throw new AssertionError("私网地址不应发起出站请求"));

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            svc.GetTokenAsync("http://127.0.0.1:8080", "u", "p", CancellationToken.None));
        Assert.Contains("内网/保留地址", ex.Message);
    }

    [Fact]
    public async Task 登录失败后负缓存窗口内_直接快速失败不再出站()
    {
        var baseUrl = $"https://um-unit-f-{ScreenSeedHelpers.NewMarker()}.example.com";
        var svc = NewService(_ => StubJson(200, "{\"code\":1,\"msg\":\"账号锁定\"}"));

        // 文案收口:上游拒绝原因(账号锁定)只进日志,异常消息为固定文案
        var first = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            svc.GetTokenAsync(baseUrl, "u", "p", CancellationToken.None));
        Assert.Contains("登录失败", first.Message);
        Assert.DoesNotContain("账号锁定", first.Message);

        // 同凭据第二次:负缓存命中,不再进上游(对外口径与上游不可用一致)
        var second = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            svc.GetTokenAsync(baseUrl, "u", "p", CancellationToken.None));
        Assert.Contains("暂不可用", second.Message);
        Assert.DoesNotContain("账号锁定", second.Message);
    }

    [Fact]
    public async Task 缓存命中_凭据未变时复用已取令牌()
    {
        var baseUrl = $"https://um-unit-g-{ScreenSeedHelpers.NewMarker()}.example.com";
        var upstreamCalls = 0;
        var svc = NewService(_ =>
        {
            var n = Interlocked.Increment(ref upstreamCalls);
            return StubJson(200, "{\"code\":0,\"data\":{\"token\":\"tk-round-" + n + "\"}}");
        });

        var (token1, _) = await svc.GetTokenAsync(baseUrl, "u", "p", CancellationToken.None);
        var (token2, _) = await svc.GetTokenAsync(baseUrl, "u", "p", CancellationToken.None);

        // 缓存有效期内二次取用必须复用首轮令牌:上游若被再次调用会返回 tk-round-2
        Assert.Equal("tk-round-1", token1);
        Assert.Equal(token1, token2);
    }

    private static MachineryTokenService NewService(Func<HttpRequestMessage, HttpResponseMessage> respond) =>
        new(new StubFactory(respond), NullLogger<MachineryTokenService>.Instance, TimeProvider.System);

    private static HttpResponseMessage StubJson(int status, string body) => new((HttpStatusCode)status)
    {
        Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
    };

    /// <summary>断言不应到达的桩分支抛出的哨兵异常(非 InvalidOperationException,保证与业务异常区分)。</summary>
    private sealed class AssertionError(string message) : Exception(message);

    /// <summary>以桩 Handler 构造的 IHttpClientFactory(每次 CreateClient 复用同一 handler,不随 dispose 销毁)。</summary>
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
