using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using XsBigData.Api.Domain.Archive;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Features.EtlGovernance;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 数据质量报表端点集成(覆盖率批次 S3):八项指标的就绪路径。
/// 汇总口径是库级计数(共存种子会掺入),只做结构性断言 + 镜像类指标与库内直查精确对账;
/// 明细按传感器编号/作业键的 marker 精确定位自种行。summary 按 days 缓存 10 分钟,
/// 需要新数据的用例各自用独占的 days 值避免命中他例缓存。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class DataQualityEndpointTests(ServerFixture fixture)
{
    private Task<SessionClient> AdminAsync() => fixture.AdminAsync();

    [Fact]
    public async Task 质量汇总_八项指标齐全且镜像指标与库内对账()
    {
        await fixture.EnsureLegacyMirrorAsync();
        // 自种两行未映射 pending + 一条水位差作业,镜像类指标可精确对账
        await fixture.SeedQuarantineAsync(new("unmapped-device", DeviceCode: $"DQ-{ScreenSeedHelpers.NewMarker()}"));
        await fixture.SeedQuarantineAsync(new("unmapped-device", DeviceCode: $"DQ-{ScreenSeedHelpers.NewMarker()}"));
        await fixture.SeedSyncStateAsync($"dq-gap-{ScreenSeedHelpers.NewMarker()}", lastId: 10, lastSourceMaxId: 40);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var expectedUnmapped = await db.Database.SqlQuery<long>($"""
            SELECT count(*) AS "Value" FROM legacy_mirror.quarantine_readings
            WHERE reason='unmapped-device' AND status='pending'
            """).SingleAsync();
        var expectedGap = await db.Database.SqlQuery<long>($"""
            SELECT count(*) AS "Value" FROM legacy_mirror.etl_sync_state
            WHERE last_source_max_id IS NOT NULL AND last_source_max_id > last_id
            """).SingleAsync();

        var admin = await AdminAsync();
        var res = await admin.GetEnvelopeAsync("/api/data-quality/summary?days=77");
        Assert.True(res.Success, res.Message);

        var rows = res.Data.EnumerateArray()
            .ToDictionary(r => r.GetProperty("metric").GetString()!, r => r.GetProperty("count").GetInt64());
        // 指标键与 MetricNames 清单一一对应(前端卡片标题的契约)
        Assert.Equal(DataQualityEndpoints.MetricNames.Keys.Order(), rows.Keys.Order());
        Assert.Equal(expectedUnmapped, rows["unmapped"]);
        Assert.Equal(expectedGap, rows["watermark-gap"]);
    }

    [Fact]
    public async Task 质量明细_未知指标_拒()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var admin = await AdminAsync();
        var res = await admin.GetEnvelopeAsync("/api/data-quality/detail?metric=not-a-metric");
        Assert.False(res.Success);
        Assert.Contains("未知指标", res.Message);
    }

    [Fact]
    public async Task 质量明细_长期无数据_自种无读数传感上榜()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var marker = ScreenSeedHelpers.NewMarker();
        var code = await SeedQualitySensorAsync(fixture, marker, QualitySensorKind.NoReading);
        var admin = await AdminAsync();

        var res = await admin.GetEnvelopeAsync("/api/data-quality/detail?metric=no-data&days=3&pageSize=200");
        Assert.True(res.Success, res.Message);
        var row = FindBySubject(res, code);
        Assert.False(row.ValueKind == JsonValueKind.Undefined, "无读数传感未出现在长期无数据明细");
        Assert.Contains("天无读数", row.GetProperty("detail").GetString());
    }

    [Fact]
    public async Task 质量明细_未来时间_自种超前读数上榜()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var marker = ScreenSeedHelpers.NewMarker();
        var code = await SeedQualitySensorAsync(fixture, marker, QualitySensorKind.FutureReading);
        var admin = await AdminAsync();

        var res = await admin.GetEnvelopeAsync("/api/data-quality/detail?metric=future-time&pageSize=200");
        Assert.True(res.Success, res.Message);
        var row = FindBySubject(res, code);
        Assert.False(row.ValueKind == JsonValueKind.Undefined, "超前读数未出现在未来时间明细");
        Assert.Contains("读数时间", row.GetProperty("detail").GetString());
    }

    [Fact]
    public async Task 质量明细_异常值_五西格玛离群传感上榜()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var marker = ScreenSeedHelpers.NewMarker();
        var code = await SeedQualitySensorAsync(fixture, marker, QualitySensorKind.Outlier);
        var admin = await AdminAsync();

        var res = await admin.GetEnvelopeAsync("/api/data-quality/detail?metric=outlier&days=90&pageSize=200");
        Assert.True(res.Success, res.Message);
        var row = FindBySubject(res, code);
        Assert.False(row.ValueKind == JsonValueKind.Undefined, "离群传感未出现在异常值明细");
        Assert.Contains("max=", row.GetProperty("metric").GetString());
        Assert.Contains("均值", row.GetProperty("detail").GetString());
    }

    [Fact]
    public async Task 质量明细_同小时跳变_自种大幅摆动传感上榜()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var marker = ScreenSeedHelpers.NewMarker();
        var code = await SeedQualitySensorAsync(fixture, marker, QualitySensorKind.HourJump);
        var admin = await AdminAsync();

        var res = await admin.GetEnvelopeAsync("/api/data-quality/detail?metric=hour-jump&pageSize=200");
        Assert.True(res.Success, res.Message);
        var row = FindBySubject(res, code);
        Assert.False(row.ValueKind == JsonValueKind.Undefined, "摆动传感未出现在同小时跳变明细");
        Assert.Contains("幅度", row.GetProperty("metric").GetString());
    }

    [Fact]
    public async Task 质量明细_无坐标设备_未挂地块传感上榜()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var marker = ScreenSeedHelpers.NewMarker();
        var code = await SeedQualitySensorAsync(fixture, marker, QualitySensorKind.NoCoord);
        var admin = await AdminAsync();

        var res = await admin.GetEnvelopeAsync("/api/data-quality/detail?metric=no-coord&pageSize=200");
        Assert.True(res.Success, res.Message);
        var row = FindBySubject(res, code);
        Assert.False(row.ValueKind == JsonValueKind.Undefined, "未挂地块传感未出现在无坐标明细");
        Assert.Equal("未挂接地块", row.GetProperty("detail").GetString());
    }

    [Fact]
    public async Task 质量明细_未映射与水位差与连败_镜像行上榜()
    {
        await fixture.EnsureLegacyMirrorAsync();
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedQuarantineAsync(new("unmapped-device", DeviceCode: $"UM-{marker}"));
        await fixture.SeedSyncStateAsync($"wmg-{marker}", lastId: 5, lastSourceMaxId: 25);
        await fixture.SeedSyncStateAsync($"cfl-{marker}", consecutiveFailures: 2, lastError: "镜像连败-" + marker);
        var admin = await AdminAsync();

        var unmapped = await admin.GetEnvelopeAsync("/api/data-quality/detail?metric=unmapped&pageSize=200");
        Assert.True(unmapped.Success, unmapped.Message);
        var row = FindBySubject(unmapped, $"UM-{marker}");
        Assert.False(row.ValueKind == JsonValueKind.Undefined, "未映射行未上榜");
        Assert.Equal("unmapped-device", row.GetProperty("metric").GetString());
        Assert.Contains("(待映射)", row.GetProperty("detail").GetString());

        var watermark = await admin.GetEnvelopeAsync("/api/data-quality/detail?metric=watermark-gap&pageSize=200");
        Assert.True(watermark.Success, watermark.Message);
        var gapRow = FindBySubject(watermark, $"wmg-{marker}");
        Assert.False(gapRow.ValueKind == JsonValueKind.Undefined, "水位差作业未上榜");
        Assert.Contains("落后 20", gapRow.GetProperty("metric").GetString());

        var failures = await admin.GetEnvelopeAsync("/api/data-quality/detail?metric=consecutive-failures&pageSize=200");
        Assert.True(failures.Success, failures.Message);
        var failRow = FindBySubject(failures, $"cfl-{marker}");
        Assert.False(failRow.ValueKind == JsonValueKind.Undefined, "连败作业未上榜");
        Assert.Contains("连败 2 次", failRow.GetProperty("metric").GetString());
        Assert.Contains("镜像连败", failRow.GetProperty("detail").GetString());
    }

    private static JsonElement FindBySubject(IntegrationTestExtensions.Envelope res, string subject) =>
        res.Data.GetProperty("items").EnumerateArray()
            .FirstOrDefault(i => i.GetProperty("subject").GetString() == subject);

    /// <summary>质量用例的底料传感(按 kind 铺读数:流水属运行态,API 不可写,直插库是纪律允许的途径)。</summary>
    private enum QualitySensorKind
    {
        NoReading,
        FutureReading,
        Outlier,
        HourJump,
        NoCoord,
    }

    private static async Task<string> SeedQualitySensorAsync(
        ServerFixture fixture, string marker, QualitySensorKind kind)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var now = Infrastructure.BeijingClock.Now;
        var model = new DeviceModel
        {
            Name = $"质量型号-{marker}", Category = DeviceCategory.Sensor, DataUnit = "1", CreateTime = now,
        };
        var sensor = new Sensor
        {
            Code = $"DQ-{marker}", Name = $"质量传感-{marker}", Model = model,
            OnlineState = DeviceOnlineState.Online, CreateTime = now,
        };
        db.Add(model);
        db.Add(sensor);

        Sensor WithChain()
        {
            // 挂齐 基地→地块→通讯节点(坐标齐备,不掺入 no-coord 口径之外的干扰面)
            var baseRow = new Base { Name = $"质量基地-{marker}", CreateTime = now };
            var plot = new Plot
            {
                Base = baseRow, Name = $"质量地块-{marker}", CenterLng = 120.1, CenterLat = 31.1, CreateTime = now,
            };
            var comm = new CommDevice
            {
                Code = $"DQC-{marker}", Name = $"质量节点-{marker}", Model = model,
                Base = baseRow, CreateTime = now,
            };
            sensor.CommDevice = comm;
            sensor.Plot = plot;
            db.AddRange(baseRow, plot, comm);
            return sensor;
        }

        switch (kind)
        {
            case QualitySensorKind.NoCoord:
                // 不挂地块不挂节点:进入"未挂接地块"口径
                break;
            case QualitySensorKind.FutureReading:
                WithChain();
                db.SensorReadings.Add(new SensorReading { Sensor = sensor, RecordedAt = now.AddDays(2), Value = 1.0 });
                break;
            case QualitySensorKind.Outlier:
                WithChain();
                // 26 点 @10 + 1 点 @5000:均值 ≈194.8、样本标准差 ≈960,5000 > 均值+5σ ✓ 触发
                for (var i = 0; i < 26; i++)
                {
                    db.SensorReadings.Add(new SensorReading
                    {
                        Sensor = sensor, RecordedAt = now.AddHours(-3).AddMinutes(i), Value = 10.0,
                    });
                }

                db.SensorReadings.Add(new SensorReading { Sensor = sensor, RecordedAt = now.AddHours(-1), Value = 5000.0 });
                break;
            case QualitySensorKind.HourJump:
                WithChain();
                // 审查修复 2026-10-07:原 -40/-20 分钟造数在 now.Minute∈[20,40) 时两笔跨小时桶,
                // date_trunc('hour') 分桶后各桶内 max-min=0,跳变永不触发(每小时的该窗口内跑必挂)。
                // 改锚定整点桶:两笔钉死同桶(:05/:10)且恒在 now 之前——Minute>=15 用本小时起点,否则退上一小时。
                var hourAnchor = now.Minute >= 15
                    ? new DateTime(now.Year, now.Month, now.Day, now.Hour, 0, 0)
                    : new DateTime(now.Year, now.Month, now.Day, now.Hour, 0, 0).AddHours(-1);
                db.SensorReadings.Add(new SensorReading { Sensor = sensor, RecordedAt = hourAnchor.AddMinutes(5), Value = 0.0 });
                db.SensorReadings.Add(new SensorReading { Sensor = sensor, RecordedAt = hourAnchor.AddMinutes(10), Value = 2000.0 });
                break;
            default:
                WithChain(); // NoReading:仅台账,无流水
                break;
        }

        await db.SaveChangesAsync();
        return sensor.Code;
    }
}
