using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Infrastructure;
using Xunit;
using XsBigData.Api.Features.Power;

namespace XsBigData.Api.Tests;

/// <summary>
/// 综合用电大屏报警列表端点集成(2026-09-30 覆盖率批次 S1):上游(配置到桩地址的老 BI)正常
/// 回包映射、500 行截断、errcode 异常信封/缺 datas.list/list 非字符串/内容非数组/连接失败各
/// 降级臂、失败回退最近成功值,以及大屏权限 403。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class PowerEndpointTests(ServerFixture fixture)
{
    [Fact]
    public async Task 上游errcode异常信封_502固定文案()
    {
        var (admin, _) = await NewPowerAdminAsync(_ => StubJson(
            200, """{"errcode":"500","datas":{"list":"[]"}}"""));
        var body = await admin.GetEnvelopeAsync("/api/power/alarms");
        Assert.False(body.Success);
        Assert.Equal("电力数据服务暂不可用,请稍后重试", body.Message);
    }

    [Fact]
    public async Task 上游缺datas_list_502固定文案()
    {
        var (admin, _) = await NewPowerAdminAsync(_ => StubJson(200, """{"errcode":"ok"}"""));
        var body = await admin.GetEnvelopeAsync("/api/power/alarms");
        Assert.False(body.Success);
        Assert.Equal("电力数据服务暂不可用,请稍后重试", body.Message);
    }

    [Fact]
    public async Task 上游list非字符串_502固定文案()
    {
        var (admin, _) = await NewPowerAdminAsync(_ => StubJson(200, """{"errcode":"ok","datas":{"list":123}}"""));
        var body = await admin.GetEnvelopeAsync("/api/power/alarms");
        Assert.False(body.Success);
        Assert.Equal("电力数据服务暂不可用,请稍后重试", body.Message);
    }

    [Fact]
    public async Task 上游list内容非JSON数组_502固定文案()
    {
        var (admin, _) = await NewPowerAdminAsync(_ => StubJson(
            200, """{"errcode":"ok","datas":{"list":"\"just a string\""}}"""));
        var body = await admin.GetEnvelopeAsync("/api/power/alarms");
        Assert.False(body.Success);
        Assert.Equal("电力数据服务暂不可用,请稍后重试", body.Message);
    }

    [Fact]
    public async Task 上游连接失败且无历史成功值_502固定文案()
    {
        var (admin, _) = await NewPowerAdminAsync(_ => throw new HttpRequestException("模拟电网侧不可达"));
        var body = await admin.GetEnvelopeAsync("/api/power/alarms");
        Assert.False(body.Success);
        Assert.Equal("电力数据服务暂不可用,请稍后重试", body.Message);
    }

    [Fact]
    public async Task 正常回包_内嵌JSON字符串解析为报警行()
    {
        var (admin, _) = await NewPowerAdminAsync(_ => StubJson(200, OkEnvelope(
            """{"StationName":"紫泉站","ChannelName":"1号主变","DeviceName":"变压器A","LogTime":"2020-05-01 12:00:00"}""",
            """{"StationName":"紫泉站","ChannelName":"2号通道","DeviceName":"变压器B","LogTime":"2020-05-02 08:00:00"}""")));
        var body = await admin.GetEnvelopeAsync("/api/power/alarms");
        Assert.True(body.Success, body.Message);
        Assert.Equal(2, body.Data.GetArrayLength());
        Assert.Equal("紫泉站", body.Data[0].GetProperty("stationName").GetString());
        Assert.Equal("1号主变", body.Data[0].GetProperty("channelName").GetString());
        Assert.Equal("变压器A", body.Data[0].GetProperty("deviceName").GetString());
        Assert.Equal("2020-05-01 12:00:00", body.Data[0].GetProperty("logTime").GetString());
    }

    [Fact]
    public async Task 上游超长列表_按500行硬上限截断()
    {
        // 501 行拼成一条内嵌 JSON 数组文本(OkEnvelope 自带方括号包裹,此处不再重复包)
        var rows = string.Join(',', Enumerable.Range(1, 501)
            .Select(i => $$"""{"StationName":"station-{{i}}","ChannelName":"ch","DeviceName":"dev","LogTime":"2020-01-01"}"""));
        var (admin, _) = await NewPowerAdminAsync(_ => StubJson(200, OkEnvelope(rows)));
        var body = await admin.GetEnvelopeAsync("/api/power/alarms");
        Assert.True(body.Success, body.Message);
        Assert.Equal(500, body.Data.GetArrayLength());
        Assert.Equal("station-1", body.Data[0].GetProperty("stationName").GetString());
        // 截断点在第 500 行:第 501 行不物化
        Assert.Equal("station-500", body.Data[499].GetProperty("stationName").GetString());
    }

    [Fact]
    public async Task 上游故障_回退最近一次成功值()
    {
        var successRows = OkEnvelope(
            """{"StationName":"兜底站","ChannelName":"通道1","DeviceName":"设备1","LogTime":"2020-06-01 00:00:00"}""");
        var upstreamAvailable = true;
        var (admin, cache) = await NewPowerAdminAsync(_ => upstreamAvailable
            ? StubJson(200, successRows)
            : throw new HttpRequestException("test upstream unavailable"));
        var fresh = await admin.GetEnvelopeAsync("/api/power/alarms");
        Assert.True(fresh.Success, fresh.Message);

        cache.Remove(PowerEndpoints.CacheKey);
        upstreamAvailable = false;
        var stale = await admin.GetEnvelopeAsync("/api/power/alarms");
        Assert.True(stale.Success, stale.Message);
        Assert.Equal("兜底站", stale.Data[0].GetProperty("stationName").GetString());
    }

    [Fact]
    public async Task 报警列表_无大屏权限403()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var noPerm = await fixture.CreateScopedUserAsync(marker, []);
        var forbidden = await noPerm.GetAsync("/api/power/alarms");
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
    }

    /// <summary>
    /// 独立 Host + 桩主 Handler,并把 external.bi9930 配到桩地址唯一化
    /// (不配置会回落编译期默认公网地址,出真实外呼,既不可复现也不允许)。
    /// </summary>
    private async Task<(SessionClient Admin, IMemoryCache Cache)> NewPowerAdminAsync(Func<HttpRequestMessage, HttpResponseMessage> respond)
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("ConnectionStrings:Default", fixture.ConnectionString);
            b.UseSetting("XsBigData:BootstrapAdminPassword", ServerFixture.AdminPassword);
            // 追加注册排后,主 Handler 以最后一次配置为准 → 桩替换真实出站
            b.ConfigureServices(services => services
                .AddHttpClient(ExternalServices.ProxyHttpClientName)
                .ConfigurePrimaryHttpMessageHandler(() => new StubUpstream(respond)));
        });
        var client = new SessionClient(
            factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false }));
        var admin = await fixture.LoginAsync(client, "admin", ServerFixture.AdminPassword);
        var saved = await admin.PutEnvelopeAsync(
            "/api/settings/external", new { bi9930 = $"https://power-{marker}.example.com" });
        Assert.True(saved.Success, saved.Message);
        return (admin, factory.Services.GetRequiredService<IMemoryCache>());
    }

    /// <summary>datas.list 是内嵌 JSON 字符串:数组先拼好,再作整体字符串序列化(引号按 JSON 转义)。</summary>
    private static string OkEnvelope(params string[] rows) =>
        "{\"errcode\":\"ok\",\"datas\":{\"list\":"
        + JsonSerializer.Serialize($"[{string.Join(',', rows)}]")
        + "}}";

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
