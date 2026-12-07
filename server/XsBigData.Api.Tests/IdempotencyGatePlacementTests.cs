using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Xunit;

using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 幂等键闸的两个装机位置判据(自建裸管线,不碰数据库):
/// ① 端点侧 <see cref="IdempotencyKeyGate.AddIdempotencyKey"/> 落下的标记,管线中间件在端点之前
/// 就读得到——闸的认领判定靠它,读不到就是逐请求静默失效;
/// ② 请求体指纹只能取在参数绑定**之前**。minimal API 的端点过滤器跑在绑定之后,
/// 那时 JSON 体已被读空,指纹只会是"空体的 SHA-256"(每份体都一样,同键换体判据静默失效)。
/// 这就是闸做成中间件而非过滤器的可执行对拍;这两条各自只有一行断言,
/// 但没有它们,闸可以整轮全绿地什么都不做。
/// </summary>
public sealed class IdempotencyGatePlacementTests : IAsyncLifetime
{
    private const string Payload = """{"destination":"指纹-A","purpose":"管线回归-位置"}""";
    private static readonly string PayloadDigest =
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(Payload)));

    private sealed record ProbeDto(string? Destination, string? Purpose);

    private readonly WebApplication _app = null!;
    private HttpClient _client = null!;

    private bool? _markedSeenByMiddleware;
    private string? _digestBeforeBinding;
    private string? _digestInsideEndpointFilter;

    public IdempotencyGatePlacementTests()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        _app = builder.Build();

        // 闸所在的那个位置:端点已选定、参数尚未绑定
        _app.Use(async (ctx, next) =>
        {
            _markedSeenByMiddleware = ctx.GetEndpoint()?.Metadata.OfType<IdempotencyKeyMetadata>().Any() == true;
            if (ctx.Request.Path == "/marked")
                _digestBeforeBinding = await IdempotencyKeyGate.ComputeBodyFingerprintAsync(ctx.Request, ctx.RequestAborted);
            await next(ctx);
        });

        _app.MapPost("/marked", (ProbeDto body) => Results.Ok(body)).AddIdempotencyKey();
        _app.MapPost("/unmarked", (ProbeDto body) => Results.Ok(body));

        // 对照组:同一份体、同一个判据,只是换到端点过滤器的位置取
        _app.MapPost("/digest-in-filter", (ProbeDto body) => Results.Ok(body))
            .AddEndpointFilter(async (invocationContext, next) =>
            {
                _digestInsideEndpointFilter = await IdempotencyKeyGate.ComputeBodyFingerprintAsync(
                    invocationContext.HttpContext.Request, invocationContext.HttpContext.RequestAborted);
                return await next(invocationContext);
            });
    }

    public async ValueTask InitializeAsync()
    {
        await _app.StartAsync();
        _client = _app.GetTestClient(); // 客户端要等宿主起来才拿得到(TestServer 未启动即取会抛)
    }

    public async ValueTask DisposeAsync()
    {
        _client.Dispose();
        await _app.DisposeAsync();
    }

    private Task<HttpResponseMessage> PostAsync(string path) =>
        _client.PostAsync(path, new StringContent(Payload, Encoding.UTF8, "application/json"));

    [Fact]
    public async Task 挂载标记在端点之前就被管线中间件读到()
    {
        await PostAsync("/unmarked");
        Assert.False(_markedSeenByMiddleware, "未挂载的端点不该带标记(否则闸会替它仲裁)");

        var marked = await PostAsync("/marked");
        marked.EnsureSuccessStatusCode();
        Assert.True(_markedSeenByMiddleware, "挂载标记没传到中间件:闸会逐请求静默不认领");
    }

    [Fact]
    public async Task 指纹必须取在参数绑定之前_晚于绑定的位置只能读到空体()
    {
        await PostAsync("/marked");
        Assert.Equal(PayloadDigest, _digestBeforeBinding);

        await PostAsync("/digest-in-filter");
        Assert.Equal(
            Convert.ToHexStringLower(SHA256.HashData(Array.Empty<byte>())),
            _digestInsideEndpointFilter);
    }
}
