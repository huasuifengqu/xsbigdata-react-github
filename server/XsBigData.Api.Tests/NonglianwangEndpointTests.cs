using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 设备信息大屏"农联网"第三方接入端点集成(2026-09-30 覆盖率批次 S1):
/// 静态采集点清单、平台配置读写(密码不回显/地址校验/维护权限),以及外部代理腿——
/// 经替换 Proxy HttpClient 主 Handler 的桩回包测:正常信封映射、信封异常/坏 JSON/
/// 登录被拒/连接失败/未配置各降级臂。真实外呼腿不测。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class NonglianwangEndpointTests(ServerFixture fixture)
{
    /// <summary>NonglianwangEndpoints 的三个 settings 键(生产侧为 private const,此处按值对齐)。</summary>
    private static readonly string[] NlwSettingKeys =
    [
        "external.nonglianwang.url",
        "external.nonglianwang.username",
        "external.nonglianwang.password",
    ];

    /// <summary>正常回包桩:登录发令牌,业务路径按上游路由回带 AppendData 的信封。</summary>
    private static HttpResponseMessage HappyRoute(HttpRequestMessage request)
    {
        var path = request.RequestUri!.AbsolutePath;
        if (path.EndsWith("/Token", StringComparison.Ordinal))
        {
            return StubJson(200, """{"access_token":"STUB-TOKEN","expires_in":3600}""");
        }

        if (path.Contains("SensorDeviceList", StringComparison.Ordinal))
        {
            return StubJson(200, request.RequestUri!.Query.Contains("searchType=2", StringComparison.Ordinal)
                ? """{"AppendData":[{"DeviceId":"9","Disabled":false}]}"""
                : """{"AppendData":[{"DeviceId":"1","Disabled":false},{"DeviceId":"2","Disabled":true},{"DeviceId":"3","Disabled":false}]}""");
        }

        if (path.Contains("historydata", StringComparison.Ordinal))
        {
            return StubJson(200, """{"AppendData":{"ColumnNames":["Time","Value"],"Rows":[["2026-09-30 10:00:00","25.1"]]}}""");
        }

        if (path.Contains("WarningsStatistics", StringComparison.Ordinal))
        {
            return StubJson(200, """{"AppendData":[{"Reason":"超上限","Total":3}]}""");
        }

        if (path.Contains("realtimerecord", StringComparison.Ordinal))
        {
            return StubJson(200, """{"AppendData":{"Data":[{"Val":25.1}]}}""");
        }

        return StubJson(200, """{"AppendData":null}""");
    }

    /// <summary>类内共享的正常桩宿主(同凭据登录一次,后续走令牌缓存)。</summary>
    private Task<(WebApplicationFactory<Program> Factory, SessionClient Admin)>? happyHost;

    [Fact]
    public async Task 采集点清单_返回静态六园区清单()
    {
        var admin = await fixture.AdminAsync();
        var body = await admin.GetEnvelopeAsync("/api/device-info/collect-points");
        Assert.True(body.Success, body.Message);
        var parks = body.Data.EnumerateArray().ToList();
        Assert.Equal(6, parks.Count);
        Assert.Equal("智慧恬园", parks[0].GetProperty("title").GetString());
        Assert.Equal("00305", parks[0].GetProperty("data")[0].GetProperty("deviceId").GetString());
    }

    [Fact]
    public async Task 平台配置_保存后回显且密码不回传()
    {
        var admin = await fixture.AdminAsync();
        await DeleteNlwSettingsAsync();

        var before = await admin.GetEnvelopeAsync("/api/device-info/config");
        Assert.True(before.Success, before.Message);
        Assert.Equal(JsonValueKind.Null, before.Data.GetProperty("baseUrl").ValueKind);
        Assert.False(before.Data.GetProperty("hasPassword").GetBoolean());

        var saved = await admin.PutEnvelopeAsync("/api/device-info/config", new
        {
            baseUrl = "https://nl-config.example.com/",
            username = "ops-user",
            password = "stub-secret",
        });
        Assert.True(saved.Success, saved.Message);

        var after = await admin.GetEnvelopeAsync("/api/device-info/config");
        Assert.True(after.Success, after.Message);
        Assert.Equal("https://nl-config.example.com", after.Data.GetProperty("baseUrl").GetString());
        Assert.Equal("ops-user", after.Data.GetProperty("username").GetString());
        Assert.True(after.Data.GetProperty("hasPassword").GetBoolean());
        // 密文字段不在回包结构里,明文密码更不会出现
        Assert.DoesNotContain("stub-secret", after.Data.GetRawText(), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(after.Data.EnumerateObject(), p => p.Name == "password");
    }

    [Fact]
    public async Task 平台配置_空地址或内网地址400()
    {
        var admin = await fixture.AdminAsync();

        var empty = await admin.PutEnvelopeAsync("/api/device-info/config", new { baseUrl = "", username = "u" });
        Assert.False(empty.Success);
        Assert.Equal("平台地址不合法", empty.Message);

        var loopback = await admin.PutEnvelopeAsync(
            "/api/device-info/config", new { baseUrl = "http://127.0.0.1:8080", username = "u" });
        Assert.False(loopback.Success);
        Assert.Contains("内网/保留地址", loopback.Message);

        var badScheme = await admin.PutEnvelopeAsync(
            "/api/device-info/config", new { baseUrl = "ftp://nl.example.com", username = "u" });
        Assert.False(badScheme.Success);
        Assert.Contains("格式无效", badScheme.Message);
    }

    [Fact]
    public async Task 平台配置_仅大屏权限的账号403()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var noManage = await fixture.CreateScopedUserAsync(marker, ["screen:view"]);
        var forbidden = await noManage.GetAsync("/api/device-info/config");
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
    }

    [Fact]
    public async Task 设备状态_在线离线计数按老版口径()
    {
        var admin = await HappyAdminAsync();
        var body = await admin.GetEnvelopeAsync("/api/device-info/status/00305");
        Assert.True(body.Success, body.Message);
        Assert.Equal(2, body.Data.GetProperty("sensing").GetProperty("online").GetInt32());
        Assert.Equal(1, body.Data.GetProperty("sensing").GetProperty("offline").GetInt32());
        Assert.Equal(1, body.Data.GetProperty("ctrl").GetProperty("online").GetInt32());
        Assert.Equal(0, body.Data.GetProperty("ctrl").GetProperty("offline").GetInt32());
    }

    [Fact]
    public async Task 实时读数_透传平台信封Data数组()
    {
        var admin = await HappyAdminAsync();
        var body = await admin.GetEnvelopeAsync("/api/device-info/realtime/00305");
        Assert.True(body.Success, body.Message);
        Assert.Equal(1, body.Data.GetArrayLength());
        Assert.Equal(25.1, body.Data[0].GetProperty("Val").GetDouble());
    }

    [Fact]
    public async Task 历史数据_原始ColumnNamesRows结构透传()
    {
        var admin = await HappyAdminAsync();
        var body = await admin.GetEnvelopeAsync("/api/device-info/history/00305");
        Assert.True(body.Success, body.Message);
        Assert.Equal("Time", body.Data.GetProperty("ColumnNames")[0].GetString());
        Assert.Equal("25.1", body.Data.GetProperty("Rows")[0][1].GetString());
    }

    [Fact]
    public async Task 报警统计_透传上游数组()
    {
        var admin = await HappyAdminAsync();
        var body = await admin.GetEnvelopeAsync("/api/device-info/warnings/00305");
        Assert.True(body.Success, body.Message);
        Assert.Equal("超上限", body.Data[0].GetProperty("Reason").GetString());
    }

    [Fact]
    public async Task 实时读数_平台信封异常502固定文案不透传上游message()
    {
        // 登录腿正常发令牌,业务腿回缺 AppendData 的信封
        var (_, admin) = await NewConfiguredHostAsync(request => request.RequestUri!.AbsolutePath
            .EndsWith("/Token", StringComparison.Ordinal)
                ? StubJson(200, """{"access_token":"STUB-TOKEN","expires_in":3600}""")
                : StubJson(200, """{"Message":"账号过期"}"""));
        var body = await admin.GetEnvelopeAsync("/api/device-info/realtime/00305");
        Assert.False(body.Success);
        Assert.Equal("设备平台响应异常,请稍后重试", body.Message);
        Assert.DoesNotContain("账号过期", body.Message); // 文案收口:上游业务 Message 只进日志
    }

    [Fact]
    public async Task 设备状态_上游报文非JSON_502固定文案()
    {
        var (_, admin) = await NewConfiguredHostAsync(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("<html>not json</html>", Encoding.UTF8, "text/html"),
        });
        var body = await admin.GetEnvelopeAsync("/api/device-info/status/00305");
        Assert.False(body.Success);
        Assert.Equal("农联网平台暂不可用,请稍后重试", body.Message);
    }

    [Fact]
    public async Task 设备状态_上游500缺AppendData_502固定文案()
    {
        var (_, admin) = await NewConfiguredHostAsync(_ => StubJson(500, """{"Message":"boom"}"""));
        var body = await admin.GetEnvelopeAsync("/api/device-info/status/00305");
        Assert.False(body.Success);
        Assert.Equal("农联网平台暂不可用,请稍后重试", body.Message);
    }

    [Fact]
    public async Task 实时读数_平台登录被拒_502固定文案()
    {
        var (_, admin) = await NewConfiguredHostAsync(_ => StubJson(
            200, """{"error_description":"账号或密码错误"}"""));
        var body = await admin.GetEnvelopeAsync("/api/device-info/realtime/00305");
        Assert.False(body.Success);
        Assert.Equal("农联网平台暂不可用,请稍后重试", body.Message);
    }

    [Fact]
    public async Task 设备状态_上游连接失败_502固定文案()
    {
        var (_, admin) = await NewConfiguredHostAsync(_ =>
            throw new HttpRequestException("模拟网络不可达"));
        var body = await admin.GetEnvelopeAsync("/api/device-info/status/00305");
        Assert.False(body.Success);
        Assert.Equal("农联网平台暂不可用,请稍后重试", body.Message);
    }

    [Fact]
    public async Task 平台未配置_实时读数提示维护_状态端点固定文案()
    {
        var admin = await fixture.AdminAsync();
        await DeleteNlwSettingsAsync();

        var realtime = await admin.GetEnvelopeAsync("/api/device-info/realtime/00305");
        Assert.False(realtime.Success);
        Assert.Equal("农联网平台未配置,请到系统设置维护", realtime.Message);

        var status = await admin.GetEnvelopeAsync("/api/device-info/status/00305");
        Assert.False(status.Success);
        Assert.Equal("农联网平台暂不可用,请稍后重试", status.Message);
    }

    private async Task<SessionClient> HappyAdminAsync()
    {
        happyHost ??= NewConfiguredHostAsync(HappyRoute);
        return (await happyHost).Admin;
    }

    /// <summary>独立 Host + 桩主 Handler:同库二次启动零成本,且不污染共享 Host 的真实外呼客户端。</summary>
    private async Task<(WebApplicationFactory<Program> Factory, SessionClient Admin)> NewStubHostAsync(
        Func<HttpRequestMessage, HttpResponseMessage> respond)
    {
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("ConnectionStrings:Default", fixture.ConnectionString);
            b.UseSetting("XsBigData:BootstrapAdminPassword", ServerFixture.AdminPassword);
            // 追加注册排在 Program.cs 之后,主 Handler 以最后一次配置为准 → 桩替换真实出站
            b.ConfigureServices(services => services
                .AddHttpClient(ExternalServices.ProxyHttpClientName)
                .ConfigurePrimaryHttpMessageHandler(() => new StubUpstream(respond)));
        });
        var client = new SessionClient(
            factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false }));
        return (factory, await fixture.LoginAsync(client, "admin", ServerFixture.AdminPassword));
    }

    /// <summary>桩宿主 + 平台凭据配置(地址唯一化:令牌缓存的负缓存键按凭据隔离,互不串扰)。</summary>
    private async Task<(WebApplicationFactory<Program> Factory, SessionClient Admin)> NewConfiguredHostAsync(
        Func<HttpRequestMessage, HttpResponseMessage> respond)
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var (factory, admin) = await NewStubHostAsync(respond);
        var saved = await admin.PutEnvelopeAsync("/api/device-info/config", new
        {
            baseUrl = $"https://nl-{marker}.example.com",
            username = $"u-{marker}",
            password = $"p-{marker}",
        });
        Assert.True(saved.Success, saved.Message);
        return (factory, admin);
    }

    /// <summary>清空农联网三个设置键(平台"未配置"态的确定性铺底)。</summary>
    private async Task DeleteNlwSettingsAsync()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        await db.SystemSettings.Where(s => NlwSettingKeys.Contains(s.Key)).ExecuteDeleteAsync();
    }

    private static HttpResponseMessage StubJson(int status, string body) => new((HttpStatusCode)status)
    {
        Content = new StringContent(body, Encoding.UTF8, "application/json"),
    };

    /// <summary>出站桩:把外部代理 HttpClient 的真实网络调用替换为进程内回包。</summary>
    private sealed class StubUpstream(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(respond(request));
    }
}
