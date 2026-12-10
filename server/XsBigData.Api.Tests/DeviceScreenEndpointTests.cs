using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Infrastructure.Data;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 设备大屏端点集成(2026-09-30 覆盖率批次 S1):首屏聚合、设备清单(在线枚举/最新读数)、
/// 历史曲线(无效时间范围/跨度上限/超万点等距抽样)、月统计(入参校验/设备名回填)、
/// 设备详情,以及基地数据范围过滤(非全域账号只见本基地)与权限防线。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class DeviceScreenEndpointTests(ServerFixture fixture)
{
    [Fact]
    public async Task 首屏聚合_种子前后差值与类别分布()
    {
        var admin = await fixture.AdminAsync();
        var before = await admin.GetEnvelopeAsync("/api/device-screen/overview");
        Assert.True(before.Success, before.Message);
        Count(before.Data, out var t0, out var on0, out var off0, out var alarm0, out var dis0, out var noCoord0);

        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");

        var after = await admin.GetEnvelopeAsync("/api/device-screen/overview");
        Assert.True(after.Success, after.Message);
        Count(after.Data, out var t1, out var on1, out var off1, out var alarm1, out var dis1, out var noCoord1);

        // 六台传感器:在线 s1/s4/s5/s6=4(禁用 s4 运行态默认在线,计数不看台账启停),
        // 离线 s2=1,报警 s3=1(且无坐标),禁用台账 s4=1
        Assert.Equal(6, t1 - t0);
        Assert.Equal(4, on1 - on0);
        Assert.Equal(1, off1 - off0);
        Assert.Equal(1, alarm1 - alarm0);
        Assert.Equal(1, dis1 - dis0);
        Assert.Equal(1, noCoord1 - noCoord0);

        // 类别分布按类别名精确计数(本用例独占的类别名)
        var byClass = after.Data.GetProperty("byClass").EnumerateArray().ToList();
        Assert.Equal(5, byClass.Single(c => c.GetProperty("name").GetString() == $"类别-{marker}")
            .GetProperty("count").GetInt32());
        Assert.Equal(1, byClass.Single(c => c.GetProperty("name").GetString() == $"类别B-{marker}")
            .GetProperty("count").GetInt32());
    }

    [Fact]
    public async Task 设备清单_在线枚举映射与最新读数与禁用标记()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync("/api/device-screen/devices");
        Assert.True(body.Success, body.Message);
        var rows = body.Data.EnumerateArray().ToList();

        // 在线态枚举映射(Online=1/Alarm=2/Offline=3);最新读数取 24h 回看窗口内最后一条
        var online = rows.Single(r => r.GetProperty("id").GetInt32() == ids.SensorOnlineId);
        Assert.Equal(1, online.GetProperty("onlineState").GetInt32());
        Assert.Equal(6.0, online.GetProperty("latestValue").GetDouble());
        Assert.NotEqual(JsonValueKind.Null, online.GetProperty("latestTime").ValueKind);
        Assert.Equal("1", online.GetProperty("unit").GetString());
        Assert.Equal($"地块-{marker}", online.GetProperty("plotName").GetString());
        Assert.Equal($"基地-{marker}", online.GetProperty("baseName").GetString());
        Assert.Equal(120.5, online.GetProperty("lng").GetDouble());

        var offline = rows.Single(r => r.GetProperty("id").GetInt32() == ids.SensorOfflineId);
        Assert.Equal(3, offline.GetProperty("onlineState").GetInt32());
        // 坑(主会话须知):24h 窗口无读数的传感器 latestValue 回 0 而非 null
        // (端点 TryGetValue 未命中取默认元组),前端会显示 0.0 而不是 —。
        Assert.Equal(0.0, offline.GetProperty("latestValue").GetDouble());

        // 报警态=2;无地块无节点坐标 → 无坐标清单
        Assert.Equal(2, rows.Single(r => r.GetProperty("id").GetInt32() == ids.SensorAlarmNoCoordId)
            .GetProperty("onlineState").GetInt32());
        Assert.Equal(JsonValueKind.Null, rows.Single(
            r => r.GetProperty("id").GetInt32() == ids.SensorAlarmNoCoordId).GetProperty("lng").ValueKind);

        // 禁用设备仍在清单(大屏以 enabled 字段区分,不做台账过滤)
        Assert.False(rows.Single(r => r.GetProperty("id").GetInt32() == ids.SensorDisabledId)
            .GetProperty("enabled").GetBoolean());
    }

    [Fact]
    public async Task 设备清单_非全域账号只见本基地()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var baseA = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var baseB = await fixture.SeedScreenGraphAsync(marker + "b", $"粮油{marker}");
        var scoped = await fixture.CreateScopedUserAsync(marker, ["screen:view"], [baseA.BaseId]);

        var body = await scoped.GetEnvelopeAsync("/api/device-screen/devices");
        Assert.True(body.Success, body.Message);
        var idsInScope = body.Data.EnumerateArray()
            .Select(r => r.GetProperty("id").GetInt32()).ToHashSet();

        Assert.Contains(baseA.SensorOnlineId, idsInScope);
        Assert.DoesNotContain(baseB.SensorOnlineId, idsInScope);
    }

    [Fact]
    public async Task 历史曲线_窗口内全量点与无效时间范围()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var from = Infrastructure.BeijingClock.Now.AddHours(-3).ToString("yyyy-MM-dd HH:mm:ss");
        var to = Infrastructure.BeijingClock.Now.AddMinutes(1).ToString("yyyy-MM-dd HH:mm:ss");
        var body = await admin.GetEnvelopeAsync(
            $"/api/device-screen/readings?sensorId={ids.SensorOnlineId}" +
            $"&from={Uri.EscapeDataString(from)}&to={Uri.EscapeDataString(to)}");
        Assert.True(body.Success, body.Message);
        Assert.Equal(3, body.Data.GetProperty("total").GetInt32());
        Assert.False(body.Data.GetProperty("sampled").GetBoolean());
        Assert.Equal(3, body.Data.GetProperty("points").GetArrayLength());
        // 点位是具名 ReadingPoint(time/value):ValueTuple 在默认 STJ 下会序列化成空对象,
        // 这里逐点钉死真实响应形状,防止"声明是数组、实际是 {}"的契约撒谎回归
        Assert.All(body.Data.GetProperty("points").EnumerateArray(), p =>
        {
            Assert.Equal(JsonValueKind.String, p.GetProperty("time").ValueKind);
            Assert.Equal(JsonValueKind.Number, p.GetProperty("value").ValueKind);
        });

        // to <= from → 业务文案拒绝
        var inverted = await admin.GetEnvelopeAsync(
            $"/api/device-screen/readings?sensorId={ids.SensorOnlineId}&from={Uri.EscapeDataString(to)}&to={Uri.EscapeDataString(from)}");
        Assert.False(inverted.Success);
        Assert.Contains("时间范围无效", inverted.Message);

        // 跨度超过 31 天上限 → 拒绝(分区裁剪前提)
        var tooLong = await admin.GetEnvelopeAsync(
            $"/api/device-screen/readings?sensorId={ids.SensorOnlineId}" +
            "&from=2026-01-01T00:00:00&to=2026-03-15T00:00:00");
        Assert.False(tooLong.Success);
        Assert.Contains("31", tooLong.Message);
    }

    [Fact]
    public async Task 历史曲线_超万点按行号取模等距抽样()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        // 10001 点落在独立时间窗(秒级间隔),用 generate_series 批量直插(毫秒级)。
        // 先清空该传感器的既有读数:种子里 sensorOldOnly 自带一条 now-30d 相对日期读数,
        // 固定窗口落在其漂移区间时它会随运行日期滑入(2026-10-04 实测翻车:10001+1=10002);
        // 每用例独立种子新建传感器,清空只影响本用例,窗口内行数自此恒定
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        await db.Database.ExecuteSqlAsync($"""
            DELETE FROM sensor_readings WHERE sensor_id = {ids.SensorOldReadingOnlyId}
            """);
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO sensor_readings (sensor_id, recorded_at, value)
            SELECT {ids.SensorOldReadingOnlyId},
                   TIMESTAMP '2026-09-01 00:00:00' + (i || ' minutes')::interval,
                   i::double precision
            FROM generate_series(1, 10001) AS i
            """);

        var body = await admin.GetEnvelopeAsync(
            $"/api/device-screen/readings?sensorId={ids.SensorOldReadingOnlyId}" +
            "&from=2026-09-01T00:00:00&to=2026-09-09T00:00:00");
        Assert.True(body.Success, body.Message);
        Assert.Equal(10001, body.Data.GetProperty("total").GetInt32());
        Assert.True(body.Data.GetProperty("sampled").GetBoolean());
        // 步长 ceil(10001/10000)=2,取 rn%2=1(含首行)= 5001 点(点位数值序列化坑同上,只断言数量)
        Assert.Equal(5001, body.Data.GetProperty("points").GetArrayLength());
    }

    [Fact]
    public async Task 历史曲线_设备不存在与越权同形()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var mine = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var missing = await admin.GetEnvelopeAsync("/api/device-screen/readings?sensorId=999999");
        Assert.False(missing.Success);
        Assert.Equal("设备不存在", missing.Message);

        // 只关联空对照基地的账号:范围外传感器与不存在同形拒绝
        var foreignBase = await fixture.ForeignBaseIdAsync();
        var scoped = await fixture.CreateScopedUserAsync(marker, ["screen:view"], [foreignBase]);
        var forbidden = await scoped.GetEnvelopeAsync(
            $"/api/device-screen/readings?sensorId={mine.SensorOnlineId}");
        Assert.False(forbidden.Success);
        Assert.Equal("设备不存在", forbidden.Message);
    }

    [Fact]
    public async Task 月统计_单设备聚合与名称单位回填()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();
        var now = Infrastructure.BeijingClock.Now;

        var body = await admin.GetEnvelopeAsync(
            $"/api/device-screen/monthly-statistics?year={now.Year}&month={now.Month}&sensorId={ids.SensorOnlineId}");
        Assert.True(body.Success, body.Message);
        var row = body.Data.EnumerateArray().Single();
        Assert.Equal(ids.SensorOnlineId, row.GetProperty("sensorId").GetInt32());
        Assert.Equal($"在线传感-{marker}", row.GetProperty("name").GetString());
        Assert.Equal($"S1-{marker}", row.GetProperty("code").GetString());
        Assert.Equal(6.0, row.GetProperty("avg").GetDouble());
        Assert.Equal(7.0, row.GetProperty("max").GetDouble());
        Assert.Equal(5.0, row.GetProperty("min").GetDouble());
        Assert.Equal(3, row.GetProperty("samples").GetInt32());
    }

    [Fact]
    public async Task 月统计_年份月份校验与数据范围收窄()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var mine = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var badYear = await admin.GetEnvelopeAsync("/api/device-screen/monthly-statistics?year=1999");
        Assert.False(badYear.Success);
        Assert.Equal("年份无效", badYear.Message);

        var badMonth = await admin.GetEnvelopeAsync("/api/device-screen/monthly-statistics?month=13");
        Assert.False(badMonth.Success);
        Assert.Equal("月份无效", badMonth.Message);

        // 范围外传感器的当月聚合不出现(空范围 = 空结果,不是全量)
        var foreignBase = await fixture.ForeignBaseIdAsync();
        var scoped = await fixture.CreateScopedUserAsync(marker, ["screen:view"], [foreignBase]);
        var now = Infrastructure.BeijingClock.Now;
        var body = await scoped.GetEnvelopeAsync(
            $"/api/device-screen/monthly-statistics?year={now.Year}&month={now.Month}");
        Assert.True(body.Success, body.Message);
        Assert.DoesNotContain(body.Data.EnumerateArray(),
            r => r.GetProperty("sensorId").GetInt32() == mine.SensorOnlineId);
    }

    [Fact]
    public async Task 设备详情_台账阈值与24小时读数()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync($"/api/device-screen/device/{ids.SensorOnlineId}");
        Assert.True(body.Success, body.Message);
        Assert.Equal(ids.SensorOnlineId, body.Data.GetProperty("id").GetInt32());
        Assert.Equal(10.0, body.Data.GetProperty("upLimit").GetDouble());
        Assert.Equal(0.0, body.Data.GetProperty("downLimit").GetDouble());
        Assert.Equal(1, body.Data.GetProperty("onlineState").GetInt32());
        Assert.Equal(3, body.Data.GetProperty("total").GetInt32());
        Assert.False(body.Data.GetProperty("sampled").GetBoolean());
        Assert.Equal(3, body.Data.GetProperty("points").GetArrayLength());

        var missing = await admin.GetEnvelopeAsync("/api/device-screen/device/999999");
        Assert.False(missing.Success);
        Assert.Equal("设备不存在", missing.Message);
    }

    [Fact]
    public async Task 设备大屏端点_匿名401_无权限码403()
    {
        var anon = fixture.NewSessionClient();
        var unauthorized = await anon.GetAsync("/api/device-screen/overview");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);

        var marker = ScreenSeedHelpers.NewMarker();
        var noPerm = await fixture.CreateScopedUserAsync(marker, []);
        var forbidden = await noPerm.GetAsync("/api/device-screen/overview");
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
    }

    /// <summary>
    /// 新鲜度按可见范围计算(审查修复 2026-12-10 P2-3):两个基地分别造"正常"与"滞后"读数,
    /// 非全域账号只看自己基地的水位——原实现取全库 max 且用全局缓存键,别的基地的新读数会
    /// 掩盖本基地的延迟,不同范围还会共键命中同一缓存值。
    /// </summary>
    [Fact]
    public async Task 首屏新鲜度_按可见基地范围计算且缓存不混用()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var fresh = await fixture.SeedFreshnessBaseAsync(marker + "f", TimeSpan.FromMinutes(30));
        var stale = await fixture.SeedFreshnessBaseAsync(marker + "s", TimeSpan.FromHours(10));

        var freshUser = await fixture.CreateScopedUserAsync(marker + "f", ["screen:view"], [fresh.BaseId]);
        var staleUser = await fixture.CreateScopedUserAsync(marker + "s", ["screen:view"], [stale.BaseId]);

        var freshBody = await freshUser.GetEnvelopeAsync("/api/device-screen/overview");
        Assert.True(freshBody.Success, freshBody.Message);
        Assert.Equal("Fresh", freshBody.Data.GetProperty("freshnessStatus").GetString());
        Assert.Null(freshBody.Data.GetProperty("syncHint").GetString());

        var staleBody = await staleUser.GetEnvelopeAsync("/api/device-screen/overview");
        Assert.True(staleBody.Success, staleBody.Message);
        Assert.Equal("Stale", staleBody.Data.GetProperty("freshnessStatus").GetString());
        Assert.Contains("6 小时", staleBody.Data.GetProperty("syncHint").GetString());

        // 再取一次:缓存按范围分桶,滞后账号不会命中正常账号的缓存值
        var staleAgain = await staleUser.GetEnvelopeAsync("/api/device-screen/overview");
        Assert.Equal("Stale", staleAgain.Data.GetProperty("freshnessStatus").GetString());
    }

    /// <summary>
    /// 新鲜度显式区分"从未上报"与"超出回看窗口"(审查修复 2026-12-10 P2-3):
    /// 原实现两者都回 null 且延迟提示一并消失,首次部署与管道全断在界面上无法区分。
    /// </summary>
    [Fact]
    public async Task 首屏新鲜度_从未上报与超窗口显式区分()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var never = await fixture.SeedFreshnessBaseAsync(marker + "n", null);
        var beyond = await fixture.SeedFreshnessBaseAsync(marker + "b", TimeSpan.FromDays(30));

        var neverUser = await fixture.CreateScopedUserAsync(marker + "n", ["screen:view"], [never.BaseId]);
        var beyondUser = await fixture.CreateScopedUserAsync(marker + "b", ["screen:view"], [beyond.BaseId]);

        var neverBody = await neverUser.GetEnvelopeAsync("/api/device-screen/overview");
        Assert.True(neverBody.Success, neverBody.Message);
        Assert.Equal("NeverReported", neverBody.Data.GetProperty("freshnessStatus").GetString());
        Assert.Contains("尚未上报", neverBody.Data.GetProperty("syncHint").GetString());

        var beyondBody = await beyondUser.GetEnvelopeAsync("/api/device-screen/overview");
        Assert.True(beyondBody.Success, beyondBody.Message);
        Assert.Equal("NoRecentData", beyondBody.Data.GetProperty("freshnessStatus").GetString());
        Assert.Contains("7 天", beyondBody.Data.GetProperty("syncHint").GetString());
    }

    /// <summary>数据范围内没有传感器时回 NoDevice(与"有设备但从未上报"区分)。</summary>
    [Fact]
    public async Task 首屏新鲜度_范围内无设备回NoDevice()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var emptyBase = await fixture.ForeignBaseIdAsync();
        var scoped = await fixture.CreateScopedUserAsync(marker, ["screen:view"], [emptyBase]);

        var body = await scoped.GetEnvelopeAsync("/api/device-screen/overview");
        Assert.True(body.Success, body.Message);
        Assert.Equal("NoDevice", body.Data.GetProperty("freshnessStatus").GetString());
    }

    private static void Count(
        JsonElement data, out int total, out int online, out int offline,
        out int alarm, out int disabled, out int noCoordinate)
    {
        total = data.GetProperty("total").GetInt32();
        online = data.GetProperty("online").GetInt32();
        offline = data.GetProperty("offline").GetInt32();
        alarm = data.GetProperty("alarm").GetInt32();
        disabled = data.GetProperty("disabled").GetInt32();
        noCoordinate = data.GetProperty("noCoordinate").GetInt32();
    }
}
