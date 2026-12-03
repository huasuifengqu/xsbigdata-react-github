using System.Security.Cryptography;
using System.Text;
using XsBigData.Api.Infrastructure.Partitioning;

namespace XsBigData.Api.Features.EtlGovernance;

/// <summary>
/// S1-08:主系统对迁移器暴露的幂等分区补建入口。迁移器写入读数/告警前若缺月分区,
/// 携带内部密钥请求补齐;补建仍失败时迁移器保留检查点等待,不跨过未覆盖区间。
/// 仅允许 Partitioning:Tables 纳管的表,端点本身不创建父表或修改保留策略。
/// </summary>
public static class PartitionRequestEndpoints
{
    internal const string EnsurePath = "/api/internal/partitions/ensure";

    public static IEndpointRouteBuilder MapPartitionRequestEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost(EnsurePath, EnsureAsync)
            .AllowAnonymous()
            .WithTags("ETL 内部");
        return app;
    }

    private static async Task<IResult> EnsureAsync(
        HttpContext http,
        IConfiguration configuration,
        PartitionMaintenanceService service,
        EnsurePartitionsRequest request,
        CancellationToken ct)
    {
        var expected = configuration["Etl:PartitionApiKey"];
        var provided = http.Request.Headers["X-Partition-Key"].ToString();
        if (string.IsNullOrEmpty(expected)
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
            var created = await service.EnsureMonthsAsync(
                request.Tables,
                request.FromMonth.ToDateTime(TimeOnly.MinValue),
                request.ToMonth.ToDateTime(TimeOnly.MinValue),
                ct);
            return Results.Ok(new { created });
        }
        catch (ArgumentException ex)
        {
            return Results.BadRequest(new { message = ex.Message });
        }
    }
}

public sealed record EnsurePartitionsRequest(string[]? Tables, DateOnly FromMonth, DateOnly ToMonth);
