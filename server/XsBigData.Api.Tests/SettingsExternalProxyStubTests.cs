using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using Xunit.Abstractions;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 外呼链路端点集成(覆盖率批次 S3,隔离 Host + 出站桩):
/// 连通性探测与无人农机代登的真实网络腿由桩主 Handler 进程内回包
/// (口径与 PowerEndpointTests 同款:追加注册排后,主 Handler 以最后一次配置为准)。
/// 用例先经设置 API 写入自己的 marker 配置,再触发端点,互不依赖执行顺序。
/// 短信渠道的真实外呼不在本批范围(真实短信通道腿列不测清单)。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class SettingsExternalProxyStubTests(ServerFixture fixture, ITestOutputHelper output) : IAsyncLifetime
{
    private WebApplicationFactory<Program> factory = null!;
    private SessionClient admin = null!;

    /// <summary>出站桩的当前回包策略(类内用例串行,直接换档)。</summary>
    private Func<HttpRequestMessage, HttpResponseMessage> respond = _ =>
        new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("pong") };

    public async Task InitializeAsync()
    {
        factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("ConnectionStrings:Default", fixture.ConnectionString);
            b.UseSetting("XsBigData:BootstrapAdminPassword", ServerFixture.AdminPassword);
            b.ConfigureServices(services => services
                .AddHttpClient(ExternalServices.ProxyHttpClientName)
                .ConfigurePrimaryHttpMessageHandler(() => new StubUpstream(req => respond(req))));
        });
        // 隔离 Host 自带限流器实例,管理端登录只占本 Host 预算
        admin = await fixture.LoginAsync(
            new SessionClient(factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false })),
            "admin", ServerFixture.AdminPassword);
    }

    public async Task DisposeAsync() => await factory.DisposeAsync();

    [Fact]
    public async Task 连通性探测_上游可达_回传上游状态码()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var saved = await admin.PutEnvelopeAsync("/api/settings/external", new { insect = $"https://probe-{marker}.example.com" });
        Assert.True(saved.Success, saved.Message);
        respond = req =>
        {
            output.WriteLine($"[桩] 探测出站:{req.Method} {req.RequestUri}");
            return new HttpResponseMessage(HttpStatusCode.Accepted) { Content = new StringContent("ok") };
        };

        var res = await admin.GetEnvelopeAsync("/api/settings/proxy/insect/probe");
        Assert.True(res.Success, res.Message);
        Assert.True(res.Data.GetProperty("reachable").GetBoolean());
        Assert.Equal(202, res.Data.GetProperty("upstreamStatus").GetInt32());
    }

    [Fact]
    public async Task 连通性探测_上游不可达_502不泄露细节()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var saved = await admin.PutEnvelopeAsync("/api/settings/external", new { power = $"https://dead-{marker}.example.com" });
        Assert.True(saved.Success, saved.Message);
        respond = _ => throw new HttpRequestException("模拟 DNS 解析失败");

        var res = await admin.GetAsync("/api/settings/proxy/power/probe");
        Assert.Equal(HttpStatusCode.BadGateway, res.StatusCode);
        var body = await res.Content.ReadAsStringAsync();
        Assert.Contains("无法连接到外部服务", body);
        Assert.DoesNotContain("DNS", body); // 上游异常细节只进服务端日志,不回传
    }

    [Fact]
    public async Task 农机嵌入地址_代登被拒_502固定文案不透传上游原因()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await SaveMachineryConfigAsync($"https://um-reject-{marker}.example.com", $"um-{marker}");
        respond = req =>
        {
            output.WriteLine($"[桩] 农机代登出站:{req.Method} {req.RequestUri}");
            return StubJson(200, "{\"code\":1,\"msg\":\"账号或密码错误\"}");
        };

        var res = await admin.GetAsync("/api/machinery/view-url");
        Assert.Equal(HttpStatusCode.BadGateway, res.StatusCode);
        var body = await res.Content.ReadAsStringAsync();
        // 文案收口:用户侧统一固定文案,上游拒绝原因(账号或密码错误)只进服务端日志
        Assert.Contains("无人农机平台登录失败,请检查配置", body);
        Assert.DoesNotContain("账号或密码错误", body);
    }

    [Fact]
    public async Task 农机嵌入地址_登录失败后_负缓存窗口内快速失败()
    {
        // 同一凭据连续两次:第一次走到上游被拒,第二次直接被负缓存拦下(对外口径=平台暂不可用)
        var marker = ScreenSeedHelpers.NewMarker();
        var baseUrl = $"https://um-fastfail-{marker}.example.com";
        await SaveMachineryConfigAsync(baseUrl, $"um-{marker}");
        var upstreamHits = 0;
        respond = _ =>
        {
            Interlocked.Increment(ref upstreamHits);
            return StubJson(200, "{\"code\":1,\"msg\":\"拒绝\"}");
        };

        var first = await admin.GetAsync("/api/machinery/view-url");
        Assert.Equal(HttpStatusCode.BadGateway, first.StatusCode);
        Assert.Contains("无人农机平台登录失败,请检查配置", await first.Content.ReadAsStringAsync());

        var second = await admin.GetAsync("/api/machinery/view-url");
        Assert.Equal(HttpStatusCode.BadGateway, second.StatusCode);
        var secondBody = await second.Content.ReadAsStringAsync();
        Assert.Contains("暂不可用", secondBody);
        Assert.DoesNotContain("登录被拒绝", secondBody);
    }

    [Fact]
    public async Task 农机嵌入地址_代登成功_拼好令牌的监控页地址()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var baseUrl = $"https://um-ok-{marker}.example.com";
        await SaveMachineryConfigAsync(baseUrl, $"um-{marker}");
        // 上游 expiresAt = 现在 + 24h(联适令牌有效期口径);端点返回前须扣除 10 分钟提前量
        var upstreamExpiresAt = new DateTimeOffset(Infrastructure.BeijingClock.Now).AddHours(24)
            .ToUnixTimeMilliseconds();
        respond = _ => StubJson(200,
            "{\"code\":0,\"data\":{\"token\":\"tk-" + marker + "\",\"expiresAt\":" + upstreamExpiresAt + "}}");

        var res = await admin.GetEnvelopeAsync("/api/machinery/view-url");
        Assert.True(res.Success, res.Message);
        var url = res.Data.GetProperty("url").GetString();
        Assert.Contains("/index/realtimemonitoring", url);
        Assert.Contains($"token=tk-{marker}", url);
        Assert.StartsWith(baseUrl, url);
        // 令牌 24h 有效,端点按 10 分钟提前量视为到期:返回值 = 上游 expiresAt - 10 分钟(精确)
        Assert.Equal(upstreamExpiresAt - 600_000, res.Data.GetProperty("expiresAt").GetInt64());
    }

    [Fact]
    public async Task 农机嵌入地址_上游返回缺令牌信封_502()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await SaveMachineryConfigAsync($"https://um-notoken-{marker}.example.com", $"um-{marker}");
        respond = _ => StubJson(200, "{\"code\":0,\"data\":{\"expiresAt\":0}}");

        var res = await admin.GetAsync("/api/machinery/view-url");
        Assert.Equal(HttpStatusCode.BadGateway, res.StatusCode);
        Assert.Contains("缺少令牌", await res.Content.ReadAsStringAsync());
    }

    private async Task SaveMachineryConfigAsync(string baseUrl, string username)
    {
        var saved = await admin.PutEnvelopeAsync("/api/machinery/config", new
        {
            baseUrl,
            username,
            password = "Um#Password1",
        });
        Assert.True(saved.Success, saved.Message);
    }

    private static HttpResponseMessage StubJson(int status, string body) => new((HttpStatusCode)status)
    {
        Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
    };

    /// <summary>出站桩:把外部代理 HttpClient 的真实网络调用替换为进程内回包。</summary>
    private sealed class StubUpstream(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(respond(request));
    }
}
