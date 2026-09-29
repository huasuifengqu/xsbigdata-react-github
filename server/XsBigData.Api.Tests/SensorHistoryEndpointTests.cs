using System.Net;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 传感器历史曲线端点集成(2026-09-30 覆盖率批次 S1):默认 7 天窗口、hours 钳制
/// (越界回落 168 / 1 小时窗口)、单位两级回翻(型号 → 类别 → 码值翻译)、
/// 不存在/禁用/越权的同形 404。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class SensorHistoryEndpointTests(ServerFixture fixture)
{
    [Fact]
    public async Task 历史曲线_默认窗口升序采样与单位翻译()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync($"/api/industry-screen/sensor-history?sensorId={ids.SensorOnlineId}");
        Assert.True(body.Success, body.Message);
        // 型号单位码 1 → ℃;采样点时间升序,保首尾
        Assert.Equal("℃", body.Data.GetProperty("unit").GetString());
        var points = body.Data.GetProperty("points");
        Assert.Equal(3, points.GetArrayLength());
        Assert.Equal(5.0, points[0].GetProperty("value").GetDouble());
        Assert.Equal(6.0, points[2].GetProperty("value").GetDouble());
        Assert.True(points[0].GetProperty("time").GetDateTime() < points[2].GetProperty("time").GetDateTime());
    }

    [Fact]
    public async Task 历史曲线_hours越界回落默认_1小时窗口收窄()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        // 0 与超出 31 天上限的 hours 一律回落默认 168 小时:三个点全量可见
        foreach (var hours in new[] { 0, 100000 })
        {
            var fallback = await admin.GetEnvelopeAsync(
                $"/api/industry-screen/sensor-history?sensorId={ids.SensorOnlineId}&hours={hours}");
            Assert.True(fallback.Success, fallback.Message);
            Assert.Equal(3, fallback.Data.GetProperty("points").GetArrayLength());
        }

        // hours=1:仅最近一小时内的两个点(50 分钟前 7.0、30 分钟前 6.0)
        var narrow = await admin.GetEnvelopeAsync(
            $"/api/industry-screen/sensor-history?sensorId={ids.SensorOnlineId}&hours=1");
        Assert.True(narrow.Success, narrow.Message);
        var points = narrow.Data.GetProperty("points");
        Assert.Equal(2, points.GetArrayLength());
        Assert.Equal(7.0, points[0].GetProperty("value").GetDouble());
        Assert.Equal(6.0, points[1].GetProperty("value").GetDouble());
    }

    [Fact]
    public async Task 历史曲线_型号缺单位时回退类别单位()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync(
            $"/api/industry-screen/sensor-history?sensorId={ids.SensorUnitFallbackId}");
        Assert.True(body.Success, body.Message);
        Assert.Equal("%", body.Data.GetProperty("unit").GetString());
    }

    [Fact]
    public async Task 历史曲线_不存在禁用越权同形404()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var mine = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var missing = await admin.GetAsync("/api/industry-screen/sensor-history?sensorId=999999");
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal("传感器不存在", (await missing.ReadEnvelopeAsync()).Message);

        // 已禁用传感器不返回历史曲线(与台账启停口径一致)
        var disabled = await admin.GetAsync($"/api/industry-screen/sensor-history?sensorId={mine.SensorDisabledId}");
        Assert.Equal(HttpStatusCode.NotFound, disabled.StatusCode);
        Assert.Equal("传感器不存在", (await disabled.ReadEnvelopeAsync()).Message);

        var foreignBase = await fixture.ForeignBaseIdAsync();
        var scoped = await fixture.CreateScopedUserAsync(marker, ["screen:view"], [foreignBase]);
        var forbidden = await scoped.GetAsync($"/api/industry-screen/sensor-history?sensorId={mine.SensorOnlineId}");
        Assert.Equal(HttpStatusCode.NotFound, forbidden.StatusCode);
        Assert.Equal("传感器不存在", (await forbidden.ReadEnvelopeAsync()).Message);
    }
}
