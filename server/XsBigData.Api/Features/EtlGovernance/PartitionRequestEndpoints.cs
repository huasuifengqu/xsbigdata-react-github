using System.Security.Cryptography;
using System.Text;
using XsBigData.Api.Infrastructure.Partitioning;

namespace XsBigData.Api.Features.EtlGovernance;

/// <summary>
/// 迁移器通过机器密钥请求补建纳管表的月分区。生产环境缺分区时持久登记并返回 503，
/// 由独立维护任务补齐，迁移器保留检查点后重试。非生产环境可直接补建。
/// </summary>
public static class PartitionRequestEndpoints
{
    internal const string EnsurePath = "/api/internal/partitions/ensure";
    internal const string RateLimitPolicyName = "partition-ensure";

    public static IEndpointRouteBuilder MapPartitionRequestEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost(EnsurePath, EnsureAsync)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicyName)
            .WithTags("ETL 内部");
        return app;
    }

    private static async Task<IResult> EnsureAsync(
        HttpContext http,
        PartitionRequestKey apiKey,
        PartitionMaintenanceService service,
        PartitionMaintenanceQueue queue,
        IHostEnvironment environment,
        EnsurePartitionsRequest request,
        CancellationToken ct)
    {
        var provided = http.Request.Headers["X-Partition-Key"].ToString();
        if (apiKey.Value is not { } expected
            || string.IsNullOrEmpty(provided)
            || !CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(provided)))
        {
            return Results.Unauthorized();
        }

        if (request.Tables is not { Length: > 0 })
        {
            return Results.BadRequest(new { message = "tables 不能为空" });
        }

        try
        {
            var from = request.FromMonth.ToDateTime(TimeOnly.MinValue);
            var to = request.ToMonth.ToDateTime(TimeOnly.MinValue);
            if (environment.IsProduction())
            {
                if (await queue.RequestAsync(request.Tables, from, to, ct))
                    return Results.Ok(new { created = 0 });

                http.Response.Headers.RetryAfter = "60";
                return Results.Json(new { message = "已登记分区维护请求，请稍后重试" },
                    statusCode: StatusCodes.Status503ServiceUnavailable);
            }

            var created = await service.EnsureMonthsAsync(
                request.Tables, from, to, ct);
            return Results.Ok(new { created });
        }
        catch (ArgumentException ex)
        {
            return Results.BadRequest(new { message = ex.Message });
        }
    }
}

public sealed record EnsurePartitionsRequest(string[]? Tables, DateOnly FromMonth, DateOnly ToMonth);

internal sealed class PartitionRequestKey(string? value)
{
    internal string? Value { get; } = value;
}
