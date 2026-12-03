using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Npgsql;
using Xunit;

namespace XsBigData.Api.Tests;

public sealed class PartitionRequestEndpointTests
{
    [Fact]
    public async Task MachineKey_EnsuresOnePartition_AndReattachesArchivedRows()
    {
        if (!await PostgresTestDatabase.EnsureAvailableAsync())
        {
            return;
        }

        var key = Guid.NewGuid().ToString("N");
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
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
        await using var conn = new NpgsqlConnection(PostgresTestDatabase.EffectiveConnectionString());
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
