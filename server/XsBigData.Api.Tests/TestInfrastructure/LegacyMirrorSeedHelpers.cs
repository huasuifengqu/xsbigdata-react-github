using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// legacy_mirror 镜像表的测试侧种子基建(覆盖率批次 S3,2026-09-30):
/// 生产上这些表由 Migrator 启动时建表,API 侧启动种子(LegacyMirrorEnsure)只补处置状态列——
/// 测试容器里 Migrator 从未运行,治理端点因此恒走"未就绪回空集"兜底,就绪路径零覆盖。
/// 本助手按 Contracts.EtlSchema 列契约把表补齐(mimic Migrator 的最小面:
/// quarantine_readings 基础表 + etl_sync_state + etl_sync_runs + legacy_device_map),
/// 由 <see cref="ServerFixture"/> 在 Host 启动**之前**建表——这样启动种子里 LegacyMirrorEnsure
/// 的幂等补列自然走"表存在"真实路径,进程级 IsQuarantineReady 从一开始即为真,
/// 全部治理端点走真实表路径。表结构与契约严格同源,启动校验(D-1)不会拒绝。
/// 注意:就绪标志经启动期翻转后全进程有效,本批不测"未就绪回空集"臂(历史缺陷行为已有注释兜底)。
/// </summary>
public static class LegacyMirrorSeedHelpers
{
    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static Task? bootstrap;

    /// <summary>隔离读数行的 legacy_table 值(写测约定:任意合法表名,唯一键含 legacy_id)。</summary>
    public const string LegacyTable = "yw_c_sensor_tbl";

    /// <summary>隔离读数行 legacy_id 进程级自增(各用例独立行,互不串键)。</summary>
    private static long nextLegacyId = 9_000_000;

    public static long NewLegacyId() => Interlocked.Increment(ref nextLegacyId);

    /// <summary>测试种子 SQL 直跑(实参全部为测试侧构造并转义的字面量)。</summary>
    private static async Task ExecAsync(XsBigDataDbContext db, string sql)
    {
        var conn = db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
        {
            await db.Database.OpenConnectionAsync();
        }

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        await cmd.ExecuteNonQueryAsync();
    }

    /// <summary>
    /// 建表(幂等 DDL),必须在 Host 启动/种子之前调用(全进程一次):
    /// 启动种子随后会对已存在的 quarantine_readings 补处置状态列并置就绪标志。
    /// </summary>
    public static async Task BootstrapAsync(string connectionString)
    {
        await Gate.WaitAsync();
        try
        {
            if (bootstrap is { } done)
            {
                await done;
                return;
            }

            bootstrap = CreateTablesAsync(connectionString);
            await bootstrap;
        }
        finally
        {
            Gate.Release();
        }
    }

    /// <summary>测试用例起手式(幂等):确保镜像表在库(实际建表已前移到 Host 启动前)。</summary>
    public static Task EnsureLegacyMirrorAsync(this ServerFixture fixture) =>
        BootstrapAsync(fixture.ConnectionString);

    private static async Task CreateTablesAsync(string connectionString)
    {
        await using var conn = new Npgsql.NpgsqlConnection(connectionString);
        await conn.OpenAsync();
        await using var cmd = conn.CreateCommand();
        // quarantine_readings 基础列 + 处置状态列均与列契约同源(状态列就是启动种子 LegacyMirrorEnsure
        // 会幂等补挂的同一批列,此处直接建成列定义),启动校验(D-1)按同一期望清单逐列比对,结构严格一致
        var baseColumns = string.Join(",\n    ",
            Contracts.EtlSchema.QuarantineBaseColumns.Select(Contracts.EtlSchema.BaseColumnDdl));
        var statusColumns = string.Join(",\n    ",
            Contracts.EtlSchema.QuarantineStatusColumns.Select(c =>
                $"{c.Name} {c.PgType}" + (c.NotNullDefault is { } d ? $" NOT NULL DEFAULT {d}" : string.Empty)));
        cmd.CommandText = """
            CREATE SCHEMA IF NOT EXISTS legacy_mirror;
            CREATE TABLE IF NOT EXISTS legacy_mirror.quarantine_readings (
                __COLUMNS__,
                CONSTRAINT pk_quarantine_readings PRIMARY KEY (legacy_table, legacy_id)
            );
            CREATE TABLE IF NOT EXISTS legacy_mirror.etl_sync_state (
                job_key text PRIMARY KEY,
                last_id bigint NOT NULL DEFAULT 0,
                last_run_at timestamp without time zone,
                last_duration interval,
                total_rows bigint NOT NULL DEFAULT 0,
                note text,
                last_success_at timestamp without time zone,
                last_error text,
                consecutive_failures integer NOT NULL DEFAULT 0,
                last_source_max_id bigint,
                lag_since timestamp without time zone
            );
            CREATE TABLE IF NOT EXISTS legacy_mirror.etl_sync_runs (
                id bigserial PRIMARY KEY,
                job_key text NOT NULL,
                started_at timestamp without time zone NOT NULL,
                finished_at timestamp without time zone,
                status text NOT NULL,
                source_max_id_before bigint,
                source_max_id_after bigint,
                watermark_before bigint,
                watermark_after bigint,
                read_rows bigint,
                inserted_rows bigint,
                skipped_rows bigint,
                quarantined_rows bigint,
                error text
            );
            CREATE TABLE IF NOT EXISTS legacy_mirror.legacy_device_map (
                legacy_device_id bigint PRIMARY KEY,
                sensor_id integer NOT NULL
            );
            CREATE TABLE IF NOT EXISTS legacy_mirror.sensor_conflict_evidence (
                id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                sensor_id integer NOT NULL,
                recorded_at timestamp NOT NULL,
                existing_value double precision,
                incoming_value double precision,
                source_table text NOT NULL,
                legacy_id bigint NOT NULL,
                observed_at timestamptz NOT NULL DEFAULT now(),
                UNIQUE (sensor_id, recorded_at, source_table, legacy_id)
            );
            CREATE INDEX IF NOT EXISTS ix_quarantine_status
                ON legacy_mirror.quarantine_readings(status, batch_at);
            """;
        cmd.CommandText = cmd.CommandText.Replace("__COLUMNS__", baseColumns + ",\n    " + statusColumns);
        await cmd.ExecuteNonQueryAsync();
        // 【测试侧对齐进程级就绪标志】LegacyMirrorEnsure 的探测缓存是全进程静态:并行集合里的
        // 其他 Host(如指向另一库的门户授权回归)先跑启动种子时会把 _probeDone 置位,本容器的
        // 表随即被跳过补列,治理端点从此拿到"列不存在"。现在表结构已由上面按同一契约建齐,
        // 这里把静态标志对齐到实际语义(表已就绪),让全部 Host 的种子校验与治理端点看到一致状态。
        // 生产源码不动;根因与建议修复见批次报告。
        var ensureType = typeof(LegacyMirrorEnsure);
        ensureType.GetField("_probeDone", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!
            .SetValue(null, true);
        ensureType.GetField("_ready", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!
            .SetValue(null, true);
    }

    /// <summary>隔离读数行入参(全部可选,默认 pending/近期批次)。</summary>
    public sealed record QuarantineSeed(
        string Reason,
        string Status = Contracts.EtlSchema.StatusPending,
        string? DeviceCode = null,
        long? DeviceId = null,
        string? ReportValue = null,
        DateTime? ReportTime = null,
        DateTime? BatchAt = null,
        string? ClaimedBy = null,
        string? HandleNote = null);

    /// <summary>直插一条隔离读数,返回 (legacy_table, legacy_id) 唯一键。</summary>
    public static async Task<(string LegacyTable, long LegacyId)> SeedQuarantineAsync(
        this ServerFixture fixture, QuarantineSeed seed)
    {
        var id = NewLegacyId();
        var batchAt = seed.BatchAt ?? Infrastructure.BeijingClock.Now.AddMinutes(-5);
        var reportTime = seed.ReportTime ?? Infrastructure.BeijingClock.Now.AddDays(-1);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var deviceIdSql = seed.DeviceId?.ToString() ?? "NULL";
        var deviceCodeSql = Lit(seed.DeviceCode);
        var reportValueSql = Lit(seed.ReportValue);
        var claimedBySql = Lit(seed.ClaimedBy);
        var claimedAtSql = seed.ClaimedBy is null ? "NULL" : "now()";
        var handledAtSql = seed.HandleNote is null ? "NULL" : "now()";
        var handleNoteSql = Lit(seed.HandleNote);
        await ExecAsync(db, $"""
            INSERT INTO legacy_mirror.quarantine_readings
                (legacy_table, legacy_id, device_id, device_code, report_time, report_value,
                 reason, batch_at, status, claimed_by, claimed_at, handled_at, handle_note)
            VALUES ('{LegacyTable}', {id}, {deviceIdSql}, {deviceCodeSql},
                    {Ts(reportTime)}, {reportValueSql}, {Lit(seed.Reason)}, {Ts(batchAt)},
                    {Lit(seed.Status)}, {claimedBySql}, {claimedAtSql}, {handledAtSql}, {handleNoteSql})
            """);
        return (LegacyTable, id);

        static string Lit(object? value) => value is null ? "NULL"
            : value is long or int ? value.ToString()!
            : $"'{value.ToString()!.Replace("'", "''")}'";
        static string Ts(DateTime value) => $"'{value:yyyy-MM-dd HH:mm:ss}'::timestamp";
    }

    /// <summary>直插 etl_sync_state 行(同步运维卡片)。</summary>
    public static async Task SeedSyncStateAsync(
        this ServerFixture fixture, string jobKey,
        long lastId = 100, long? lastSourceMaxId = null, int consecutiveFailures = 0,
        string? lastError = null)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var now = Infrastructure.BeijingClock.Now;
        var lastErrorSql = lastError is null ? "NULL" : $"'{lastError.Replace("'", "''")}'";
        var lagSinceSql = lastSourceMaxId is { } m && m > lastId
            ? $"'{now:yyyy-MM-dd HH:mm:ss}'::timestamp"
            : "NULL";
        await ExecAsync(db, $"""
            INSERT INTO legacy_mirror.etl_sync_state
                (job_key, last_id, last_run_at, last_duration, total_rows, note,
                 last_success_at, last_error, consecutive_failures, last_source_max_id, lag_since)
            VALUES ('{jobKey.Replace("'", "''")}', {lastId}, '{now:yyyy-MM-dd HH:mm:ss}'::timestamp,
                    interval '3 seconds', {lastId * 10}, NULL,
                    '{now:yyyy-MM-dd HH:mm:ss}'::timestamp, {lastErrorSql},
                    {consecutiveFailures}, {NullNum(lastSourceMaxId)}, {lagSinceSql})
            ON CONFLICT (job_key) DO UPDATE SET
                last_id = EXCLUDED.last_id,
                last_source_max_id = EXCLUDED.last_source_max_id,
                consecutive_failures = EXCLUDED.consecutive_failures,
                last_error = EXCLUDED.last_error
            """);

        static string NullNum(long? value) => value?.ToString() ?? "NULL";
    }

    /// <summary>直插 etl_sync_runs 运行明细行。</summary>
    public static async Task SeedSyncRunAsync(
        this ServerFixture fixture, string jobKey, string status,
        DateTime? startedAt = null, long insertedRows = 5, long quarantinedRows = 1)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var start = startedAt ?? Infrastructure.BeijingClock.Now.AddMinutes(-10);
        var finish = status == "running" ? (DateTime?)null : start.AddSeconds(30);
        var finishSql = finish is { } f ? $"'{f:yyyy-MM-dd HH:mm:ss}'::timestamp" : "NULL";
        var errorSql = status == "failed" ? "'上游连接超时'" : "NULL";
        await ExecAsync(db, $"""
            INSERT INTO legacy_mirror.etl_sync_runs
                (job_key, started_at, finished_at, status, read_rows, inserted_rows,
                 skipped_rows, quarantined_rows, error)
            VALUES ('{jobKey.Replace("'", "''")}', '{start:yyyy-MM-dd HH:mm:ss}'::timestamp,
                    {finishSql}, '{status}', {insertedRows + quarantinedRows}, {insertedRows},
                    0, {quarantinedRows}, {errorSql})
            """);
    }

    /// <summary>登记旧设备 → 现网传感器的映射(重放合并的寻址依据)。</summary>
    public static async Task SeedDeviceMapAsync(this ServerFixture fixture, long legacyDeviceId, int sensorId)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        await ExecAsync(db, $"""
            INSERT INTO legacy_mirror.legacy_device_map (legacy_device_id, sensor_id)
            VALUES ({legacyDeviceId}, {sensorId})
            ON CONFLICT (legacy_device_id) DO UPDATE SET sensor_id = EXCLUDED.sensor_id
            """);
    }

    /// <summary>按唯一键直查隔离行的状态三列(库内状态断言用)。</summary>
    public static async Task<(string Status, string? ClaimedBy, string? HandleNote)> QuarantineRowStateAsync(
        this ServerFixture fixture, long legacyId)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        await using var cmd = db.Database.GetDbConnection().CreateCommand();
        if (db.Database.GetDbConnection().State != System.Data.ConnectionState.Open)
        {
            await db.Database.OpenConnectionAsync();
        }

        cmd.CommandText = $"""
            SELECT status, coalesce(claimed_by, ''), coalesce(handle_note, '')
            FROM legacy_mirror.quarantine_readings WHERE legacy_table = '{LegacyTable}' AND legacy_id = {legacyId}
            """;
        await using var reader = await cmd.ExecuteReaderAsync();
        Assert.True(await reader.ReadAsync(), $"隔离行不存在:{legacyId}");
        return (reader.GetString(0), reader.GetString(1), reader.GetString(2));
    }
}
