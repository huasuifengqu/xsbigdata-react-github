using System.Text.Json;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Hosting;
using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 限流 429 统一文案(文案修复批次 #15,2026-10-13):此前三处限流只设 RejectionStatusCode、
/// 拒绝空体,本组测试经真实 RateLimitingMiddleware(TestServer 起最小宿主,挂产线同款
/// RateLimitRejection.OnRejectedAsync)钉死 429 响应形态——统一信封 + Retry-After 头。
/// </summary>
public sealed class RateLimitRejectionTests : IDisposable
{
    private readonly WebApplication app;
    private readonly HttpClient client;

    public RateLimitRejectionTests()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddRateLimiter(o =>
        {
            // 与 ServiceRegistration/Portal/Admin 三处产线注册同款的三件套
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            o.OnRejected = RateLimitRejection.OnRejectedAsync;
            o.AddPolicy("test-tight", ctx => RateLimitPartition.GetFixedWindowLimiter("per-ip",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 2, Window = TimeSpan.FromMinutes(1) }));
        });
        app = builder.Build();
        app.UseRateLimiter();
        app.MapGet("/api/ping", () => Results.Ok(new { ok = true }))
            .RequireRateLimiting("test-tight");
        app.Start();
        client = app.GetTestClient();
    }

    [Fact]
    public async Task 窗口耗尽_429统一信封与RetryAfter头()
    {
        Assert.Equal(System.Net.HttpStatusCode.OK,
            (await client.GetAsync("/api/ping")).StatusCode);
        Assert.Equal(System.Net.HttpStatusCode.OK,
            (await client.GetAsync("/api/ping")).StatusCode);

        // 第 3 发:固定窗口(2/分)耗尽 → 429 + 信封文案 + Retry-After(来自失败租约元数据)
        var rejected = await client.GetAsync("/api/ping");
        Assert.Equal(System.Net.HttpStatusCode.TooManyRequests, rejected.StatusCode);
        Assert.NotNull(rejected.Headers.RetryAfter);

        var body = await JsonSerializer.DeserializeAsync<JsonElement>(
            await rejected.Content.ReadAsStreamAsync());
        Assert.False(body.GetProperty("success").GetBoolean());
        Assert.Equal(RateLimitRejection.ThrottledMessage, body.GetProperty("message").GetString());
    }

    public void Dispose()
    {
        client.Dispose();
        app.DisposeAsync().AsTask().GetAwaiter().GetResult();
    }
}
