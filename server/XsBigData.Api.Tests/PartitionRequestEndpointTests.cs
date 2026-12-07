using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;
using XsBigData.Api.Infrastructure.Data;
using XsBigData.Api.Infrastructure.Partitioning;

namespace XsBigData.Api.Tests;

[Collection(ServerFixture.CollectionName)]
public sealed class PartitionRequestEndpointTests(ServerFixture fixture)
{
    [Fact]
    public async Task 未配置密钥的请求返回401并占用限流额度()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var factory = fixture.Factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Etl:PartitionApiKey", "");
            builder.UseSetting("RateLimiting:PartitionEnsurePermitLimit", "1");
        });
        using var client = factory.CreateClient();
        const string path = "/api/internal/partitions/ensure";
        var body = new { tables = new[] { "alert_events" }, fromMonth = "2137-08-01", toMonth = "2137-08-01" };
        using var first = await client.PostAsJsonAsync(path, body, ct);
        using var second = await client.PostAsJsonAsync(path, body, ct);
        Assert.Equal(HttpStatusCode.Unauthorized, first.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, second.StatusCode);
        Assert.NotNull(second.Headers.RetryAfter);
    }

    [Fact]
    public async Task 生产补建请求先落队列且维护任务可重复执行()
    {
        await using var factory = fixture.Factory.WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.UseSetting("Partitioning:Enabled", "false");
        });
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var queue = scope.ServiceProvider.GetRequiredService<PartitionMaintenanceQueue>();
        var month = new DateTime(2138, 8, 1);
        try
        {
            Assert.False(await queue.RequestAsync(["alert_events"], month, month, default));
            Assert.False(await queue.RequestAsync(["alert_events"], month, month, default));
            Assert.Equal(1, await db.Database.SqlQuery<int>($"""
                SELECT count(*)::int AS "Value" FROM partition_maintenance_requests
                WHERE table_name = 'alert_events' AND month = DATE '2138-08-01' AND completed_at IS NULL
                """).SingleAsync());
            Assert.False(await db.Database.SqlQuery<bool>($"""
                SELECT to_regclass('public.alert_events_2138_08') IS NOT NULL AS "Value"
                """).SingleAsync());

            await queue.RunOnceAsync(db, default);
            await queue.RunOnceAsync(db, default);
            Assert.True(await queue.RequestAsync(["alert_events"], month, month, default));
            Assert.Equal(1, await db.Database.SqlQuery<int>($"""
                SELECT count(*)::int AS "Value" FROM partition_maintenance_requests
                WHERE table_name = 'alert_events' AND month = DATE '2138-08-01' AND completed_at IS NOT NULL
                """).SingleAsync());

            await InterruptDetachAsync(db);
            Assert.False(await queue.RequestAsync(["alert_events"], month, month, default));
            await queue.RunOnceAsync(db, default);
            Assert.True(await queue.RequestAsync(["alert_events"], month, month, default));
        }
        finally
        {
            await db.Database.ExecuteSqlRawAsync("""
                DELETE FROM partition_maintenance_requests WHERE table_name = 'alert_events' AND month = DATE '2138-08-01';
                DROP TABLE IF EXISTS public.alert_events_2138_08;
                """);
        }
    }

    private static async Task InterruptDetachAsync(XsBigDataDbContext db)
    {
        await using var reader = new NpgsqlConnection(db.Database.GetConnectionString());
        await using var maintenance = new NpgsqlConnection(db.Database.GetConnectionString());
        await reader.OpenAsync();
        await maintenance.OpenAsync();
        await using var readerTransaction = await reader.BeginTransactionAsync();
        await using var read = new NpgsqlCommand("SELECT 1 FROM public.alert_events LIMIT 0", reader, readerTransaction);
        await read.ExecuteNonQueryAsync();

        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await using var detach = new NpgsqlCommand("""
            ALTER TABLE public.alert_events DETACH PARTITION public.alert_events_2138_08 CONCURRENTLY
            """, maintenance);
        var detached = detach.ExecuteNonQueryAsync(timeout.Token);
        while (!await db.Database.SqlQuery<bool>($"""
                   SELECT EXISTS (SELECT FROM pg_inherits
                       WHERE inhrelid = 'public.alert_events_2138_08'::regclass AND inhdetachpending) AS "Value"
                   """).SingleAsync(timeout.Token))
        {
            await Task.Delay(50, timeout.Token);
        }

        await timeout.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => detached);
        await readerTransaction.RollbackAsync();
    }

    [Fact]
    public async Task MachineKey_EnsuresOnePartition_AndReattachesArchivedRows()
    {
        var key = Guid.NewGuid().ToString("N");
        await using var factory = fixture.Factory.WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.UseSetting("Etl:PartitionApiKey", key);
            builder.UseSetting("Partitioning:Enabled", "false");
        });
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
        const string endpoint = "/api/internal/partitions/ensure";
        var body = new { tables = new[] { "alert_events" }, fromMonth = "2137-08-01", toMonth = "2137-08-01" };

        using var denied = await client.PostAsJsonAsync(endpoint, body);
        Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);

        client.DefaultRequestHeaders.Add("X-Partition-Key", key);
        await using var conn = new NpgsqlConnection(fixture.ConnectionString);
        await conn.OpenAsync();
        const string drop = "DROP TABLE IF EXISTS public.alert_events_2137_08";
        try
        {
            var results = await Task.WhenAll(EnsureAsync(), EnsureAsync());
            Assert.Equal(new[] { 0, 1 }, results.Order());

            await using var archive = new NpgsqlCommand("""
                INSERT INTO public.alert_events (occurred_at, target_type, target_id, target_name, alert_type, notify_state)
                VALUES ('2137-08-03', 1, 456, 'partition-test', 1, 0);
                ALTER TABLE public.alert_events DETACH PARTITION public.alert_events_2137_08;
                """, conn);
            await archive.ExecuteNonQueryAsync();

            Assert.Equal(1, await EnsureAsync());
            Assert.Equal(0, await EnsureAsync());
            await using var query = new NpgsqlCommand("""
                SELECT count(*) FROM public.alert_events
                WHERE occurred_at = '2137-08-03' AND target_name = 'partition-test'
                """, conn);
            Assert.Equal(1L, await query.ExecuteScalarAsync());
        }
        finally
        {
            await using var cleanup = new NpgsqlCommand(drop, conn);
            await cleanup.ExecuteNonQueryAsync();
        }

        async Task<int> EnsureAsync()
        {
            using var response = await client.PostAsJsonAsync(endpoint, body);
            response.EnsureSuccessStatusCode();
            var result = await response.Content.ReadFromJsonAsync<EnsureResult>();
            return Assert.IsType<EnsureResult>(result).Created;
        }
    }

    private sealed record EnsureResult(int Created);
}
