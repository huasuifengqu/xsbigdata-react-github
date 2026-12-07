using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;
using XsBigData.Api.Infrastructure.Partitioning;

namespace XsBigData.Api.Bootstrap;

internal static class DatabaseMaintenance
{
    internal const string Prepare = "prepare";
    internal const string Partitions = "partitions";
    private const string Flag = "--database-maintenance";
    // 维护命令跨进程互斥；会话锁随非池化维护连接断开而释放。
    private const int MaintenanceLock = 7_813_444;

    internal static string? ReadMode(string[] args)
    {
        var flags = args.Where(arg => arg == Flag || arg.StartsWith(Flag + "=", StringComparison.Ordinal)).ToArray();
        if (flags.Length == 0)
            return null;
        if (flags.Length == 1 && flags[0] == Flag + "=" + Prepare)
            return Prepare;
        if (flags.Length == 1 && flags[0] == Flag + "=" + Partitions)
            return Partitions;
        throw new ArgumentException("使用 --database-maintenance=prepare 或 --database-maintenance=partitions");
    }

    internal static async Task RunAsync(IServiceProvider services, string mode, CancellationToken ct)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var queue = scope.ServiceProvider.GetRequiredService<PartitionMaintenanceQueue>();
        // 锁连接独立，迁移、种子和分区各自仍使用既有事务边界。
        var connectionString = new Npgsql.NpgsqlConnectionStringBuilder(db.Database.GetConnectionString())
        {
            Pooling = false
        };
        await using var connection = new Npgsql.NpgsqlConnection(connectionString.ConnectionString);
        await connection.OpenAsync(ct);
        await using var command = new Npgsql.NpgsqlCommand("SELECT pg_advisory_lock($1)", connection);
        command.Parameters.Add(new Npgsql.NpgsqlParameter<int> { TypedValue = MaintenanceLock });
        await command.ExecuteNonQueryAsync(ct);

        if (mode == Prepare)
        {
            await scope.ServiceProvider.GetRequiredService<DbSeeder>().SeedAsync(scope.ServiceProvider, cancellationToken: ct);
            await queue.PrepareUpcomingAsync(db, ct);
            await VerifyAsync(scope.ServiceProvider, ct);
        }
        else
        {
            await queue.RunOnceAsync(db, ct);
        }
    }

    internal static async Task VerifyAsync(IServiceProvider scopedServices, CancellationToken ct)
    {
        var db = scopedServices.GetRequiredService<XsBigDataDbContext>();
        var pending = await db.Database.GetPendingMigrationsAsync(ct);
        if (pending.Any())
            throw new InvalidOperationException("数据库还有待执行迁移，请先运行 --database-maintenance=prepare");

        var ready = await db.Database.SqlQuery<bool>($"""
            SELECT to_regclass('public.auth_login_throttle') IS NOT NULL
                AND to_regclass('public.auth_altcha_consumptions') IS NOT NULL
                AND to_regclass('public.partition_maintenance_requests') IS NOT NULL AS "Value"
            """).SingleAsync(ct);
        if (!ready || !await db.Users.AnyAsync(u => u.Username == "admin" && u.PasswordHash != null, ct))
            throw new InvalidOperationException("数据库附属表或种子未就绪，请先运行 --database-maintenance=prepare");

        await LegacyMirrorEnsure.ProbeRuntimeAsync(db,
            scopedServices.GetRequiredService<ILoggerFactory>().CreateLogger("DatabaseMaintenance"), ct);
        await scopedServices.GetRequiredService<PartitionMaintenanceQueue>().VerifyCurrentAsync(db, ct);
    }
}
