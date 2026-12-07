using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>派生请求清单判定(直调 internal 纯函数,不碰管线):8 条产/验口令路径全命中,
/// 兄弟端点与方法不匹配者放行。漏项不会报错只会失去保护,这份清单因此必须有对账面。</summary>
public sealed class PasswordDerivationGatePathTests
{
    private static bool Judge(string method, string path)
    {
        var ctx = new DefaultHttpContext();
        ctx.Request.Method = method;
        ctx.Request.Path = path;
        return PasswordDerivationGate.IsDerivationRequest(ctx.Request);
    }

    [Theory]
    [InlineData("POST", "/api/auth/login")]
    [InlineData("POST", "/api/auth/password")]
    [InlineData("POST", "/api/auth/setup")]
    [InlineData("POST", "/api/auth/account/2fa/disable")]
    [InlineData("POST", "/api/portal/auth/login")]
    [InlineData("POST", "/api/portal/auth/register")]
    [InlineData("POST", "/api/portal/auth/password")]
    [InlineData("PUT", "/api/users/5/password")]
    // 尾斜杠归一:路由对尾斜杠不敏感,闸门不能留下"加个 / 即不占额度"的旁路
    [InlineData("POST", "/api/auth/login/")]
    [InlineData("PUT", "/api/users/5/password/")]
    // 大小写不敏感(与限流分区、CSRF 闸门口径一致)
    [InlineData("POST", "/API/AUTH/LOGIN")]
    public void 派生路径全命中(string method, string path)
    {
        Assert.True(Judge(method, path), $"{method} {path} 应占用派生额度");
    }

    [Theory]
    // 方法不匹配
    [InlineData("GET", "/api/auth/login")]
    [InlineData("PUT", "/api/auth/password")]
    [InlineData("POST", "/api/users/5/password")]
    // 兄弟端点(不跑口令派生,排进内存闸只会挡住廉价请求)
    [InlineData("POST", "/api/auth/logout")]
    [InlineData("POST", "/api/auth/me")]
    [InlineData("POST", "/api/auth/2fa/verify")]
    [InlineData("POST", "/api/auth/account/2fa/setup")]
    [InlineData("POST", "/api/auth/account/2fa/confirm")]
    [InlineData("POST", "/api/portal/auth/logout")]
    [InlineData("PUT", "/api/users/5/roles")]
    [InlineData("PUT", "/api/users/5/bases")]
    [InlineData("PUT", "/api/users/5")]
    [InlineData("POST", "/api/users")]
    public void 非派生路径放行(string method, string path)
    {
        Assert.False(Judge(method, path), $"{method} {path} 不该占用派生额度");
    }
}

/// <summary>
/// 派生闸的管线行为(自建裸管线,不碰数据库):并发额度 1、总在途上限 2 的最小档,
/// 用挂起端点钉住三件事——超上限立即 429(等都不等,不给用连接占位的机会)、排队等满
/// 超时后 429、腾出位子后排队者照常放行。429 形状(状态码/Retry-After/信封)是前端
/// 提示分支的契约,一并断言。
/// </summary>
public sealed class PasswordDerivationGatePipelineTests : IAsyncLifetime
{
    /// <summary>挂起闸内端点的扳机:xunit 每用例新建实例,管线与扳机天然隔离。</summary>
    private readonly TaskCompletionSource hold = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private readonly WebApplication app;
    private HttpClient client = null!;

    public PasswordDerivationGatePipelineTests()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        app = builder.Build();

        // 最小档:并发 1、在途(含排队)上限 2——第三个并发派生请求必被立即拒绝
        app.UsePasswordDerivationGate(concurrency: 1, maxInFlight: 2);
        // 闸内路径:挂到扳机释放,模拟一次正在进行的 Argon2id 派生
        app.MapPost("/api/auth/login", async (HttpContext ctx) =>
        {
            await hold.Task.WaitAsync(TimeSpan.FromSeconds(30), ctx.RequestAborted);
            await ctx.Response.WriteAsJsonAsync(new { ok = true });
        });
        // 闸外对照路径
        app.MapGet("/api/health", (HttpContext ctx) => ctx.Response.WriteAsJsonAsync(new { ok = true }));
    }

    public async ValueTask InitializeAsync()
    {
        await app.StartAsync();
        client = app.GetTestClient();
    }

    public async ValueTask DisposeAsync()
    {
        client.Dispose();
        await app.DisposeAsync();
    }

    private Task<HttpResponseMessage> PostLoginAsync() =>
        client.PostAsync("/api/auth/login", new StringContent("{}", Encoding.UTF8, "application/json"));

    private static void AssertBusyEnvelope(HttpResponseMessage res, JsonElement body)
    {
        Assert.Equal(System.Net.HttpStatusCode.TooManyRequests, res.StatusCode);
        Assert.NotNull(res.Headers.RetryAfter);
        Assert.Equal(PasswordDerivationGate.QueueTimeoutSeconds, res.Headers.RetryAfter!.Delta!.Value.Seconds);
        Assert.False(body.GetProperty("success").GetBoolean());
        Assert.Equal(PasswordDerivationGate.BusyMessage, body.GetProperty("message").GetString());
    }

    [Fact]
    public async Task 非派生请求不进闸_挂起期照常放行()
    {
        var held = PostLoginAsync();
        await Task.Delay(200); // 让挂起请求先占住并发额度

        var health = await client.GetAsync("/api/health");
        Assert.Equal(System.Net.HttpStatusCode.OK, health.StatusCode);

        hold.TrySetResult();
        (await held).Dispose();
    }

    [Fact]
    public async Task 在途超上限_立即429且形状完整()
    {
        var first = PostLoginAsync();
        await Task.Delay(200);
        var second = PostLoginAsync();
        await Task.Delay(200); // 时序容限:确保第二个已计入在途(排队中),第三个才必然超限

        var third = await PostLoginAsync();
        using (third)
        {
            var body = await JsonSerializer.DeserializeAsync<JsonElement>(
                await third.Content.ReadAsStreamAsync());
            AssertBusyEnvelope(third, body);
        }

        hold.TrySetResult();
        (await first).Dispose();
        (await second).Dispose();
    }

    [Fact]
    public async Task 排队等满超时_429且形状完整()
    {
        var first = PostLoginAsync();
        await Task.Delay(200);

        // 第二个请求在额度内排队,等满 QueueTimeoutSeconds 仍无位子 → 429
        var second = await PostLoginAsync();
        using (second)
        {
            var body = await JsonSerializer.DeserializeAsync<JsonElement>(
                await second.Content.ReadAsStreamAsync());
            AssertBusyEnvelope(second, body);
        }

        hold.TrySetResult();
        (await first).Dispose();
    }

    [Fact]
    public async Task 排队者等到位子_正常放行()
    {
        var first = PostLoginAsync();
        await Task.Delay(200);
        var second = PostLoginAsync();

        hold.TrySetResult(); // 释放闸内请求,排队者拿到位子继续

        using var secondRes = await second;
        Assert.Equal(System.Net.HttpStatusCode.OK, secondRes.StatusCode);
        (await first).Dispose();
    }
}
