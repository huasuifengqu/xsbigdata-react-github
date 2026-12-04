using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;
using XsBigData.Api.Infrastructure.Data;
using XsBigData.Api.Infrastructure.Partitioning;
using XsBigData.Contracts;

namespace XsBigData.Api.Tests;

/// <summary>
/// ETL 治理域端点集成(覆盖率批次 S3):镜像表由测试侧种子基建(<see cref="LegacyMirrorSeedHelpers"/>)补齐,
/// 全部端点走真实表路径。用例各自种唯一键的隔离行/运行行,断言状态码 + 信封文案 + 库内状态流转,
/// 不做行数类全局断言(共存数据免串扰)。管理端会话复用进程级共享会话。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class EtlGovernanceMirrorEndpointTests(ServerFixture fixture)
{
    private Task<SessionClient> AdminAsync() => fixture.AdminAsync();

    // ---- 隔离数据:列表 / 汇总 / 校验 ----

    [Fact]
    public async Task 隔离列表_按原因与状态筛选命中自种行()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var badValue = await fixture.SeedQuarantineAsync(new("bad-value"));
        var unmapped = await fixture.SeedQuarantineAsync(new(
            "unmapped-device", Status: "ignored", DeviceCode: $"QC-{badValue.LegacyId}"));
        var admin = await AdminAsync();
        var from = Uri.EscapeDataString(DateTime.Now.AddDays(-2).ToString("yyyy-MM-dd HH:mm:ss"));

        var byReason = await admin.GetEnvelopeAsync($"/api/quarantine?page=1&pageSize=50&reason=bad-value&from={from}");
        Assert.True(byReason.Success, byReason.Message);
        var reasonIds = byReason.Data.GetProperty("items").EnumerateArray()
            .Select(i => i.GetProperty("legacyId").GetInt64()).ToList();
        Assert.Contains(badValue.LegacyId, reasonIds);
        Assert.DoesNotContain(unmapped.LegacyId, reasonIds);
        Assert.True(byReason.Data.GetProperty("total").GetInt32() >= 1);

        var byStatus = await admin.GetEnvelopeAsync("/api/quarantine?page=1&pageSize=200&status=ignored");
        Assert.True(byStatus.Success);
        var ignoredIds = byStatus.Data.GetProperty("items").EnumerateArray()
            .Select(i => i.GetProperty("legacyId").GetInt64()).ToList();
        Assert.Contains(unmapped.LegacyId, ignoredIds);
        Assert.DoesNotContain(badValue.LegacyId, ignoredIds);
    }

    [Fact]
    public async Task 隔离列表_设备编号过滤_通配符按字面匹配不退化()
    {
        await fixture.EnsureLegacyMirrorAsync();
        // 审查 XS-SEC-09:入参 "%" 必须被转义为字面量——含 "%" 的编号只命中自己,不退化为全表模糊
        var marker = ScreenSeedHelpers.NewMarker();
        var wildcard = await fixture.SeedQuarantineAsync(new("unmapped-device", DeviceCode: $"100%{marker}阀"));
        var plain = await fixture.SeedQuarantineAsync(new("unmapped-device", DeviceCode: $"100X{marker}阀"));
        var admin = await AdminAsync();

        var res = await admin.GetEnvelopeAsync(
            $"/api/quarantine?page=1&pageSize=100&deviceCode={Uri.EscapeDataString("100%")}");
        Assert.True(res.Success, res.Message);
        var ids = res.Data.GetProperty("items").EnumerateArray()
            .Select(i => i.GetProperty("legacyId").GetInt64()).ToList();
        Assert.Contains(wildcard.LegacyId, ids);
        Assert.DoesNotContain(plain.LegacyId, ids);
    }

    [Fact]
    public async Task 隔离列表_时间范围无效或超365天_拒()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var admin = await AdminAsync();
        var boundary = Uri.EscapeDataString("2026-05-10 00:00:00");

        var reversed = await admin.GetEnvelopeAsync($"/api/quarantine?from={boundary}&to={boundary}");
        Assert.False(reversed.Success);
        Assert.Contains("时间范围无效", reversed.Message);

        var tooLong = await admin.GetEnvelopeAsync(
            $"/api/quarantine?from={Uri.EscapeDataString("2025-01-01 00:00:00")}&to={Uri.EscapeDataString("2026-06-01 00:00:00")}");
        Assert.False(tooLong.Success);
        Assert.Contains("366", tooLong.Message);
    }

    [Fact]
    public async Task 隔离汇总_按原因乘状态分组_时间窗校验同口径()
    {
        await fixture.EnsureLegacyMirrorAsync();
        await fixture.SeedQuarantineAsync(new("time-out-of-range", Status: "pending"));
        var admin = await AdminAsync();

        var summary = await admin.GetEnvelopeAsync(
            $"/api/quarantine/summary?from={Uri.EscapeDataString(DateTime.Now.AddDays(-2).ToString("yyyy-MM-dd HH:mm:ss"))}");
        Assert.True(summary.Success, summary.Message);
        var target = summary.Data.EnumerateArray().FirstOrDefault(r =>
            r.GetProperty("reason").GetString() == "time-out-of-range"
            && r.GetProperty("status").GetString() == "pending");
        Assert.False(target.ValueKind == System.Text.Json.JsonValueKind.Undefined, "自种的 越界×pending 组合未出现在汇总");
        Assert.True(target.GetProperty("count").GetInt64() >= 1);

        var reversed = await admin.GetEnvelopeAsync(
            $"/api/quarantine/summary?from={Uri.EscapeDataString("2026-06-01 00:00:00")}&to={Uri.EscapeDataString("2026-06-01 00:00:00")}");
        Assert.False(reversed.Success);
        Assert.Contains("时间范围无效", reversed.Message);
    }

    // ---- 隔离数据:认领 ----

    [Fact]
    public async Task 认领_pending行_库内转claimed并记录认领人()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var row1 = await fixture.SeedQuarantineAsync(new("bad-value", ReportValue: "not-a-number"));
        var row2 = await fixture.SeedQuarantineAsync(new("bad-value", ReportValue: ""));
        var admin = await AdminAsync();

        var claim = await admin.PostEnvelopeAsync("/api/quarantine/claim", new
        {
            ids = new[]
            {
                new { legacyTable = row1.LegacyTable, legacyId = row1.LegacyId },
                new { legacyTable = row2.LegacyTable, legacyId = row2.LegacyId },
            },
        });
        Assert.True(claim.Success, claim.Message);
        Assert.Contains("已认领", claim.Message);

        var (status1, claimedBy1, _) = await fixture.QuarantineRowStateAsync(row1.LegacyId);
        Assert.Equal("claimed", status1);
        Assert.Equal("系统管理员", claimedBy1);
        var (status2, _, _) = await fixture.QuarantineRowStateAsync(row2.LegacyId);
        Assert.Equal("claimed", status2);
    }

    [Fact]
    public async Task 认领_筛选条件非法_拒()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var row = await fixture.SeedQuarantineAsync(new("bad-value"));
        var admin = await AdminAsync();
        var key = new { legacyTable = row.LegacyTable, legacyId = row.LegacyId };

        // 白名单外状态(requireStatus=pending 下传 replayed 不可认领)
        var badStatus = await admin.PostEnvelopeAsync("/api/quarantine/claim",
            new { ids = new[] { key }, status = "replayed" });
        Assert.False(badStatus.Success);
        Assert.Contains("认领条件无效", badStatus.Message);

        // 白名单外原因
        var badReason = await admin.PostEnvelopeAsync("/api/quarantine/claim",
            new { ids = new[] { key }, reason = "自由文本注入" });
        Assert.False(badReason.Success);
        Assert.Contains("认领条件无效", badReason.Message);

        // legacy_table 白名单外(含空格/符号,防注入纵深)
        var badTable = await admin.PostEnvelopeAsync("/api/quarantine/claim",
            new { ids = new[] { new { legacyTable = "bad table; drop", legacyId = row.LegacyId } } });
        Assert.False(badTable.Success);
        Assert.Contains("认领条件无效", badTable.Message);
    }

    [Fact]
    public async Task 认领_他人已认领_无可认领行()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var row = await fixture.SeedQuarantineAsync(new("bad-value", Status: "claimed", ClaimedBy: "someone-else"));
        var admin = await AdminAsync();

        var claim = await admin.PostEnvelopeAsync("/api/quarantine/claim",
            new { ids = new[] { new { legacyTable = row.LegacyTable, legacyId = row.LegacyId } } });
        Assert.False(claim.Success);
        Assert.Contains("没有可认领的行", claim.Message);
    }

    [Fact]
    public async Task 认领_超1000个键_条件拒()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var admin = await AdminAsync();
        var keys = Enumerable.Range(0, 1001)
            .Select(i => new { legacyTable = LegacyMirrorSeedHelpers.LegacyTable, legacyId = (long)i });
        var claim = await admin.PostEnvelopeAsync("/api/quarantine/claim", new { ids = keys });
        Assert.False(claim.Success);
        Assert.Contains("认领条件无效", claim.Message);
    }

    // ---- 隔离数据:忽略 ----

    [Fact]
    public async Task 忽略_未填备注_拒()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var admin = await AdminAsync();
        var res = await admin.PostEnvelopeAsync("/api/quarantine/ignore",
            new { ids = new[] { new { legacyTable = LegacyMirrorSeedHelpers.LegacyTable, legacyId = 1L } }, note = "  " });
        Assert.False(res.Success);
        Assert.Contains("忽略必须填写处置备注", res.Message);
    }

    [Fact]
    public async Task 忽略_pending行_落ignored并带处置备注()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var row = await fixture.SeedQuarantineAsync(new("bad-value"));
        var admin = await AdminAsync();

        var ignore = await admin.PostEnvelopeAsync("/api/quarantine/ignore",
            new { ids = new[] { new { legacyTable = row.LegacyTable, legacyId = row.LegacyId } }, note = "源端脏数据,人工核销" });
        Assert.True(ignore.Success, ignore.Message);
        Assert.Contains("已忽略", ignore.Message);

        var (status, claimedBy, note) = await fixture.QuarantineRowStateAsync(row.LegacyId);
        Assert.Equal("ignored", status);
        Assert.Equal("系统管理员", claimedBy);
        Assert.Equal("源端脏数据,人工核销", note);
    }

    [Fact]
    public async Task 忽略_他人认领的行_不可动()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var row = await fixture.SeedQuarantineAsync(new("bad-value", Status: "claimed", ClaimedBy: "同事甲"));
        var admin = await AdminAsync();

        var ignore = await admin.PostEnvelopeAsync("/api/quarantine/ignore",
            new { ids = new[] { new { legacyTable = row.LegacyTable, legacyId = row.LegacyId } }, note = "试图忽略他人认领" });
        Assert.False(ignore.Success);
        Assert.Contains("没有可忽略的行", ignore.Message);

        var (status, claimedBy, _) = await fixture.QuarantineRowStateAsync(row.LegacyId);
        Assert.Equal("claimed", status);
        Assert.Equal("同事甲", claimedBy);
    }

    [Fact]
    public async Task 忽略_筛选条件非法_拒()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var admin = await AdminAsync();
        var res = await admin.PostEnvelopeAsync("/api/quarantine/ignore",
            new { reason = "乱写的", note = "备注" });
        Assert.False(res.Success);
        Assert.Contains("忽略条件无效", res.Message);
    }

    // ---- 隔离数据:重放 ----

    [Fact]
    public async Task 重放_无本人认领的可重放行_拒()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var admin = await AdminAsync();
        var res = await admin.PostEnvelopeAsync("/api/quarantine/replay",
            new { ids = new[] { new { legacyTable = LegacyMirrorSeedHelpers.LegacyTable, legacyId = 7_654_321L } } });
        Assert.False(res.Success);
        Assert.Contains("没有本人认领且可重放的行", res.Message);
    }

    [Fact]
    public async Task 人工重放与自动重放并发_保留唯一读数和异值证据()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var (sensorId, _) = await SeedReplaySensorAsync(ScreenSeedHelpers.NewMarker());
        var legacyDevice = LegacyMirrorSeedHelpers.NewLegacyId();
        var time = Infrastructure.BeijingClock.Today.AddHours(5);
        var partitions = fixture.Factory.Services.GetRequiredService<PartitionMaintenanceService>();
        await partitions.EnsureMonthsAsync(["sensor_readings"], time, time, CancellationToken.None);
        var automatic = await fixture.SeedQuarantineAsync(new("unmapped-device", DeviceId: legacyDevice, ReportValue: "10", ReportTime: time));
        var manual = await fixture.SeedQuarantineAsync(new("unmapped-device", DeviceId: legacyDevice, ReportValue: "20", ReportTime: time));
        var bad = await fixture.SeedQuarantineAsync(new("unmapped-device", DeviceId: legacyDevice, ReportValue: "1e999", ReportTime: time));
        var unselected = await fixture.SeedQuarantineAsync(new("unmapped-device", Status: "claimed",
            DeviceId: legacyDevice, ReportValue: "40", ReportTime: time.AddMinutes(1), ClaimedBy: "系统管理员"));
        var otherUser = await fixture.SeedQuarantineAsync(new("unmapped-device", Status: "claimed",
            DeviceId: legacyDevice, ReportValue: "50", ReportTime: time.AddMinutes(2), ClaimedBy: "同事甲"));

        await using var conn = new NpgsqlConnection(fixture.ConnectionString);
        await conn.OpenAsync();
        await using (var map = new NpgsqlCommand("INSERT INTO legacy_mirror.legacy_device_map VALUES ($1, $2)", conn))
        {
            map.Parameters.AddWithValue(legacyDevice);
            map.Parameters.AddWithValue(sensorId);
            await map.ExecuteNonQueryAsync();
        }

        var admin = await AdminAsync();
        var claim = await admin.PostEnvelopeAsync("/api/quarantine/claim", new
        {
            ids = new[] { manual, bad }.Select(key => new { legacyTable = key.LegacyTable, legacyId = key.LegacyId }),
        });
        Assert.True(claim.Success, claim.Message);

        await using var competing = new NpgsqlConnection(fixture.ConnectionString);
        await competing.OpenAsync();
        await using var tx = await competing.BeginTransactionAsync(System.Data.IsolationLevel.ReadCommitted);
        var sql = QuarantineSql.StageReplay("q.status = 'pending' AND q.reason = 'unmapped-device' AND q.legacy_table = $1 AND q.legacy_id = $2", "500");
        await using (var stage = new NpgsqlCommand(sql, competing, tx))
        {
            stage.Parameters.AddWithValue(automatic.LegacyTable);
            stage.Parameters.AddWithValue(automatic.LegacyId);
            await stage.ExecuteNonQueryAsync();
        }
        await using var autoInsert = new NpgsqlCommand(QuarantineSql.InsertReplayReadings, competing, tx);
        Assert.Equal(1, await autoInsert.ExecuteNonQueryAsync());

        var pending = admin.PostEnvelopeAsync("/api/quarantine/replay", new
        {
            ids = new[] { manual, bad, otherUser }.Select(key => new { legacyTable = key.LegacyTable, legacyId = key.LegacyId }),
        });
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await using (var blocked = new NpgsqlCommand("""
            SELECT EXISTS (
                SELECT FROM pg_stat_activity WHERE wait_event_type = 'Lock'
                AND query LIKE '%INSERT INTO sensor_readings%'
            )
            """, conn))
        {
            while (!pending.IsCompleted && await blocked.ExecuteScalarAsync(timeout.Token) is not true)
            {
                await Task.Delay(30, timeout.Token);
            }

            Assert.False(pending.IsCompleted, "人工操作应等待并发事务确定同键读数");
        }

        await using var autoFinish = new NpgsqlCommand(QuarantineSql.FinishReplay, competing, tx);
        Assert.Equal(1, await autoFinish.ExecuteNonQueryAsync());
        await tx.CommitAsync();
        var result = await pending;
        Assert.True(result.Success, result.Message);
        Assert.Equal(("replayed", "", "已转入 sensor_readings"), await fixture.QuarantineRowStateAsync(automatic.LegacyId));
        Assert.Equal(("replayed", "系统管理员", "同键异值，保留已存在读数"), await fixture.QuarantineRowStateAsync(manual.LegacyId));
        Assert.Equal(("pending", "系统管理员", "坏值不可重放"), await fixture.QuarantineRowStateAsync(bad.LegacyId));
        Assert.Equal("claimed", (await fixture.QuarantineRowStateAsync(unselected.LegacyId)).Status);
        Assert.Equal("claimed", (await fixture.QuarantineRowStateAsync(otherUser.LegacyId)).Status);
        await using var verify = new NpgsqlCommand("""
            SELECT (SELECT count(*) FROM sensor_readings WHERE sensor_id=$1 AND value=10 AND recorded_at=$2),
                   (SELECT count(*) FROM legacy_mirror.sensor_conflict_evidence WHERE sensor_id=$1 AND recorded_at=$2
                       AND legacy_id=$3 AND existing_value=10 AND incoming_value=20),
                   (SELECT reason FROM legacy_mirror.quarantine_readings WHERE legacy_table=$4 AND legacy_id=$5)
            """, conn);
        verify.Parameters.AddWithValue(sensorId);
        verify.Parameters.AddWithValue(time);
        verify.Parameters.AddWithValue(manual.LegacyId);
        verify.Parameters.AddWithValue(bad.LegacyTable);
        verify.Parameters.AddWithValue(bad.LegacyId);
        await using var row = await verify.ExecuteReaderAsync();
        Assert.True(await row.ReadAsync());
        Assert.Equal(1L, row.GetInt64(0));
        Assert.Equal(1L, row.GetInt64(1));
        Assert.Equal("bad-value", row.GetString(2));
    }

    [Fact]
    public async Task 重放_条件非法_拒()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var admin = await AdminAsync();
        // requireStatus=claimed 下传 pending → 条件无效
        var res = await admin.PostEnvelopeAsync("/api/quarantine/replay",
            new { status = "pending" });
        Assert.False(res.Success);
        Assert.Contains("重放条件无效", res.Message);
    }

    // ---- 同步运维 ----

    [Fact]
    public async Task 同步状态_返回自种作业行_含连败与水位()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedSyncStateAsync($"jobs-{marker}", lastId: 100,
            lastSourceMaxId: 500, consecutiveFailures: 3, lastError: "上游超时-" + marker);
        var admin = await AdminAsync();

        var res = await admin.GetEnvelopeAsync("/api/etl-governance/sync-states");
        Assert.True(res.Success, res.Message);
        var row = res.Data.EnumerateArray()
            .FirstOrDefault(r => r.GetProperty("jobKey").GetString() == $"jobs-{marker}");
        Assert.False(row.ValueKind == System.Text.Json.JsonValueKind.Undefined, "自种作业行未出现在同步状态列表");
        Assert.Equal(100, row.GetProperty("lastId").GetInt64());
        Assert.Equal(500, row.GetProperty("lastSourceMaxId").GetInt64());
        Assert.Equal(3, row.GetProperty("consecutiveFailures").GetInt32());
        Assert.Contains(marker, row.GetProperty("lastError").GetString());
    }

    [Fact]
    public async Task 运行明细_筛选作业与状态_时间窗校验()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedSyncRunAsync($"runs-{marker}", "success");
        await fixture.SeedSyncRunAsync($"runs-{marker}", "failed");
        await fixture.SeedSyncRunAsync($"other-{marker}", "failed");
        var admin = await AdminAsync();

        var byJob = await admin.GetEnvelopeAsync($"/api/etl-governance/sync-runs?page=1&pageSize=50&jobKey=runs-{marker}");
        Assert.True(byJob.Success, byJob.Message);
        var jobs = byJob.Data.GetProperty("items").EnumerateArray()
            .Select(i => i.GetProperty("jobKey").GetString()).ToList();
        Assert.NotEmpty(jobs);
        Assert.All(jobs, j => Assert.Equal($"runs-{marker}", j));
        Assert.True(byJob.Data.GetProperty("total").GetInt32() >= 2);

        var byStatus = await admin.GetEnvelopeAsync(
            $"/api/etl-governance/sync-runs?page=1&pageSize=50&jobKey=runs-{marker}&status=failed");
        Assert.True(byStatus.Success);
        var failed = byStatus.Data.GetProperty("items").EnumerateArray().ToList();
        Assert.NotEmpty(failed);
        Assert.All(failed, i => Assert.Equal("failed", i.GetProperty("status").GetString()));
        Assert.Contains("上游连接超时", failed[0].GetProperty("error").GetString());

        var boundary = Uri.EscapeDataString("2026-06-01 00:00:00");
        var reversed = await admin.GetEnvelopeAsync($"/api/etl-governance/sync-runs?from={boundary}&to={boundary}");
        Assert.False(reversed.Success);
        Assert.Contains("时间范围无效", reversed.Message);

        var tooLong = await admin.GetEnvelopeAsync(
            $"/api/etl-governance/sync-runs?from={Uri.EscapeDataString("2025-01-01 00:00:00")}&to={Uri.EscapeDataString("2026-06-01 00:00:00")}");
        Assert.False(tooLong.Success);
        Assert.Contains("时间范围过大", tooLong.Message);
    }

    [Fact]
    public async Task 运行摘要_按作业聚合成功失败计数()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedSyncRunAsync($"sum-{marker}", "success", insertedRows: 10, quarantinedRows: 2);
        await fixture.SeedSyncRunAsync($"sum-{marker}", "success", insertedRows: 5, quarantinedRows: 0);
        await fixture.SeedSyncRunAsync($"sum-{marker}", "failed", insertedRows: 0, quarantinedRows: 1);
        var admin = await AdminAsync();

        var res = await admin.GetEnvelopeAsync("/api/etl-governance/runs-summary?days=7");
        Assert.True(res.Success, res.Message);
        var row = res.Data.EnumerateArray()
            .FirstOrDefault(r => r.GetProperty("jobKey").GetString() == $"sum-{marker}");
        Assert.False(row.ValueKind == System.Text.Json.JsonValueKind.Undefined, "自种作业未出现在运行摘要");
        Assert.Equal(2, row.GetProperty("successRuns").GetInt64());
        Assert.Equal(1, row.GetProperty("failedRuns").GetInt64());
        Assert.Equal(15, row.GetProperty("insertedRows").GetInt64());
        Assert.Equal(3, row.GetProperty("quarantinedRows").GetInt64());
    }

    /// <summary>重放用例共用的底料传感器:挂到通讯节点与基地(合并归属链完整)。</summary>
    private async Task<(int SensorId, int BaseId)> SeedReplaySensorAsync(string marker)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var now = Infrastructure.BeijingClock.Now;
        var model = new global::XsBigData.Api.Domain.Device.DeviceModel
        {
            Name = $"重放型号-{marker}", Category = global::XsBigData.Api.Domain.Device.DeviceCategory.Sensor,
            DataUnit = "1", CreateTime = now,
        };
        var baseRow = new global::XsBigData.Api.Domain.Archive.Base { Name = $"重放基地-{marker}", CreateTime = now };
        var comm = new global::XsBigData.Api.Domain.Device.CommDevice
        {
            Code = $"R-{marker}", Name = $"重放节点-{marker}", Model = model,
            Base = baseRow, CreateTime = now,
        };
        var sensor = new global::XsBigData.Api.Domain.Device.Sensor
        {
            Code = $"RS-{marker}", Name = $"重放传感-{marker}", Model = model, CommDevice = comm,
            OnlineState = global::XsBigData.Api.Domain.Device.DeviceOnlineState.Online, CreateTime = now,
        };
        db.AddRange(model, baseRow, comm, sensor);
        await db.SaveChangesAsync();
        return (sensor.Id, baseRow.Id);
    }
}
