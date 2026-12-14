using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 产业大屏子页端点集成(2026-09-30 覆盖率批次 S1):聚合读数(种植占比/设备状态/报警月统计)、
/// 环境与水土窗口统计、远程控制清单、地图打点(打点/物联节点)、农田图层配置与文件的全链信封语义;
/// 时效窗口与分页钳制在端点上的落点、无权限码 403。种子经直插助手逐用例独立铺底,
/// 聚合断言全部配唯一产业过滤或按 marker 精确定位,免受共存数据污染。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class IndustryScreenEndpointTests(ServerFixture fixture)
{
    [Fact]
    public async Task 种植种类占比_按品种汇总面积降序且无品种归入未分类()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedVarietySurveyAsync(marker, includeUncategorized: true);
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync("/api/industry-screen/variety-occupation");
        Assert.True(body.Success, body.Message);
        var rows = body.Data.EnumerateArray().ToList();

        // 无产业参数 = 全产业:同一品种(水稻)在粮油 150 + 蔬菜 500,按品种名合并汇总
        var rice = FindRow(rows, $"水稻-{marker}");
        var corn = FindRow(rows, $"玉米-{marker}");
        var uncategorized = FindRow(rows, "未分类");
        Assert.Equal(650, rice.GetProperty("area").GetInt64());
        Assert.Equal(30, corn.GetProperty("area").GetInt64());
        Assert.Equal(9, uncategorized.GetProperty("area").GetInt64());
        // 降序:同响应内水稻必须在玉米之前
        Assert.True(rows.FindIndex(r => r.GetProperty("name").GetString() == $"水稻-{marker}")
            < rows.FindIndex(r => r.GetProperty("name").GetString() == $"玉米-{marker}"));
    }

    [Fact]
    public async Task 种植种类占比_中文产业反查数字码过滤_未命中产业为空()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedVarietySurveyAsync(marker);
        var admin = await fixture.AdminAsync();

        var rice = await admin.GetEnvelopeAsync(
            $"/api/industry-screen/variety-occupation?industry={Uri.EscapeDataString("粮油")}");
        Assert.True(rice.Success);
        Assert.Contains(rice.Data.EnumerateArray(), r => r.GetProperty("name").GetString() == $"水稻-{marker}");

        // 普查行只按数字码比对,库内没有产业 9 的行 → 空数组
        var none = await admin.GetEnvelopeAsync("/api/industry-screen/variety-occupation?industry=9");
        Assert.True(none.Success);
        Assert.Empty(none.Data.EnumerateArray());
    }

    [Fact]
    public async Task 设备状态统计_按产业过滤的双环计数()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync(
            $"/api/industry-screen/device-status?industry={Uri.EscapeDataString($"蔬菜{marker}")}");
        Assert.True(body.Success, body.Message);
        // 控制器开、关各一台均在线，禁用设备不计入离线。
        Assert.Equal(3, body.Data.GetProperty("sensorOnline").GetInt32());
        Assert.Equal(1, body.Data.GetProperty("sensorOffline").GetInt32());
        Assert.Equal(2, body.Data.GetProperty("controllerOnline").GetInt32());
        Assert.Equal(0, body.Data.GetProperty("controllerOffline").GetInt32());

        await using var conn = new Npgsql.NpgsqlConnection(fixture.ConnectionString);
        await conn.OpenAsync(TestContext.Current.CancellationToken);
        await using var update = new Npgsql.NpgsqlCommand("""
            UPDATE control_devices SET online_state=3 WHERE id=$1;
            """, conn);
        update.Parameters.AddWithValue(ids.ControlOffId);
        await update.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
        var path = "/api/industry-screen/device-status?industry=" + Uri.EscapeDataString($"蔬菜{marker}");
        var offline = await admin.GetEnvelopeAsync(path);
        Assert.Equal(1, offline.Data.GetProperty("controllerOnline").GetInt32());
        Assert.Equal(1, offline.Data.GetProperty("controllerOffline").GetInt32());
    }

    [Fact]
    public async Task 控制器跨企业挂接_产业统计与清单和打点按原企业归属()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var node = await fixture.SeedScreenGraphAsync(marker, $"花卉{marker}");
        var owner = await fixture.SeedScreenGraphAsync(ScreenSeedHelpers.NewMarker(), $"其他{marker}");
        await using var conn = new Npgsql.NpgsqlConnection(fixture.ConnectionString);
        await conn.OpenAsync(TestContext.Current.CancellationToken);
        await using var update = new Npgsql.NpgsqlCommand("UPDATE control_devices SET source_base_id=$1 WHERE id=$2", conn);
        update.Parameters.AddWithValue(owner.BaseId);
        update.Parameters.AddWithValue(node.ControlOnId);
        await update.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
        var admin = await fixture.AdminAsync();
        const string prefix = "/api/industry-screen/";
        var filter = "?industry=" + Uri.EscapeDataString($"花卉{marker}");
        var status = await admin.GetEnvelopeAsync(prefix + "device-status" + filter);
        Assert.Equal(1, status.Data.GetProperty("controllerOnline").GetInt32());
        var list = await admin.GetEnvelopeAsync(prefix + "control-devices" + filter);
        Assert.Equal(node.ControlOffId, Assert.Single(list.Data.EnumerateArray()).GetProperty("id").GetInt32());
        var points = await admin.GetEnvelopeAsync(prefix + "map-points" + filter);
        Assert.DoesNotContain(points.Data.EnumerateArray(), p => p.GetProperty("name").GetString() == $"控制器开-{marker}");
        var other = await admin.GetEnvelopeAsync(prefix + "device-status?industry=" + Uri.EscapeDataString($"其他{marker}"));
        Assert.Equal(3, other.Data.GetProperty("controllerOnline").GetInt32());
    }

    [Fact]
    public async Task 同名控制器保留两个设备ID并标注不同端口()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, marker);
        await using var conn = new Npgsql.NpgsqlConnection(fixture.ConnectionString);
        await conn.OpenAsync(TestContext.Current.CancellationToken);
        await using var update = new Npgsql.NpgsqlCommand("""
            UPDATE control_devices SET name='卷膜机', port_num=CASE WHEN id=$1 THEN 9 ELSE 22 END
            WHERE id IN ($1,$2)
            """, conn);
        update.Parameters.AddWithValue(ids.ControlOnId);
        update.Parameters.AddWithValue(ids.ControlOffId);
        await update.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
        var admin = await fixture.AdminAsync();
        var body = await admin.GetEnvelopeAsync("/api/industry-screen/control-devices?industry=" + marker);
        var names = body.Data.EnumerateArray().ToDictionary(x => x.GetProperty("id").GetInt32(), x => x.GetProperty("name").GetString());
        Assert.Equal("卷膜机（端口9）", names[ids.ControlOnId]);
        Assert.Equal("卷膜机（端口22）", names[ids.ControlOffId]);
    }

    [Fact]
    public async Task 设备状态统计_非全域且无关联基地的账号全零()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var scoped = await fixture.CreateScopedUserAsync(marker, ["screen:view"]);
        var body = await scoped.GetEnvelopeAsync("/api/industry-screen/device-status");
        Assert.True(body.Success, body.Message);
        Assert.Equal(0, body.Data.GetProperty("sensorOnline").GetInt32());
        Assert.Equal(0, body.Data.GetProperty("sensorOffline").GetInt32());
        Assert.Equal(0, body.Data.GetProperty("controllerOnline").GetInt32());
        Assert.Equal(0, body.Data.GetProperty("controllerOffline").GetInt32());
    }

    [Fact]
    public async Task 报警月统计_近12个月逐月补零且产业过滤计数()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedScreenGraphAsync(marker, $"粮油{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync(
            $"/api/industry-screen/alarm-monthly?industry={Uri.EscapeDataString($"粮油{marker}")}");
        Assert.True(body.Success, body.Message);
        var rows = body.Data.EnumerateArray().ToList();
        Assert.Equal(12, rows.Count);
        // 首行是 11 个月前:无种子数据应为 0,且月份格式 yyyy-MM
        Assert.Equal(0, rows[0].GetProperty("count").GetInt32());
        Assert.Matches(@"^\d{4}-\d{2}$", rows[0].GetProperty("month").GetString());
        // 倒数第二行 = 上月(控制器告警 1 条),末行 = 本月(传感器告警 2 条)
        Assert.Equal(1, rows[^2].GetProperty("count").GetInt32());
        Assert.Equal(2, rows[^1].GetProperty("count").GetInt32());
    }

    [Fact]
    public async Task 环境实时数据_24小时窗口统计与最新值及单位翻译()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync("/api/industry-screen/environment");
        Assert.True(body.Success, body.Message);
        var rows = body.Data.EnumerateArray().ToList();

        var online = FindRow(rows, $"在线传感-{marker}");
        Assert.Equal("℃", online.GetProperty("unit").GetString());
        Assert.Equal(6.0, online.GetProperty("latest").GetDouble());
        Assert.Equal(7.0, online.GetProperty("max").GetDouble());
        Assert.Equal(5.0, online.GetProperty("min").GetDouble());
        Assert.Equal(6.0, online.GetProperty("avg").GetDouble());

        // 离线/仅旧读数的传感器:窗口内无读数,统计值为空(前端显示 —)
        var offline = FindRow(rows, $"离线传感-{marker}");
        Assert.Equal(JsonValueKind.Null, offline.GetProperty("latest").ValueKind);
        var oldOnly = FindRow(rows, $"旧读数传感-{marker}");
        Assert.Equal(JsonValueKind.Null, oldOnly.GetProperty("latest").ValueKind);
    }

    [Fact]
    public async Task 水土数据月统计_本月窗口与类别单位回退()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedScreenGraphAsync(marker, $"水产{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync("/api/industry-screen/soil-monthly");
        Assert.True(body.Success, body.Message);
        var rows = body.Data.EnumerateArray().ToList();

        var online = FindRow(rows, $"在线传感-{marker}");
        Assert.Equal(6.0, online.GetProperty("latest").GetDouble());
        Assert.Equal(7.0, online.GetProperty("max").GetDouble());
        // 单位回退链:型号无单位 → 类别单位 6 → %
        var fallback = FindRow(rows, $"单位回退传感-{marker}");
        Assert.Equal("%", fallback.GetProperty("unit").GetString());
    }

    [Fact]
    public async Task 远程控制清单_按产业过滤且带开关态()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"花卉{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync(
            $"/api/industry-screen/control-devices?industry={Uri.EscapeDataString($"花卉{marker}")}");
        Assert.True(body.Success, body.Message);
        var rows = body.Data.EnumerateArray().ToList();
        Assert.Equal(2, rows.Count); // 禁用(c3)与无节点(c4)不出现

        var on = rows.Single(r => r.GetProperty("id").GetInt32() == ids.ControlOnId);
        Assert.Equal($"控制器开-{marker}", on.GetProperty("name").GetString());
        Assert.Equal($"控制器型号-{marker}", on.GetProperty("modelName").GetString());
        Assert.Equal($"地块-{marker}", on.GetProperty("plotName").GetString());
        Assert.True(on.GetProperty("onOff").GetBoolean());
        Assert.False(rows.Single(r => r.GetProperty("id").GetInt32() == ids.ControlOffId).GetProperty("onOff").GetBoolean());
    }

    [Fact]
    public async Task 地图打点_三类设备坐标优先级与无坐标剔除()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"种业{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync("/api/industry-screen/map-points");
        Assert.True(body.Success, body.Message);
        var rows = body.Data.EnumerateArray().ToList();

        // 传感器:坐标取通讯节点,在线态随运行态输出
        var sensor = rows.Single(r => r.GetProperty("name").GetString() == $"在线传感-{marker}");
        Assert.Equal("sensor", sensor.GetProperty("category").GetString());
        Assert.Equal($"类别-{marker}", sensor.GetProperty("className").GetString());
        Assert.Equal("Online", sensor.GetProperty("online").GetString());
        Assert.Equal(120.55, sensor.GetProperty("lng").GetDouble());
        Assert.Equal(31.65, sensor.GetProperty("lat").GetDouble());
        Assert.Equal("Offline", rows.Single(
            r => r.GetProperty("name").GetString() == $"离线传感-{marker}").GetProperty("online").GetString());

        // 摄像机:无自身坐标时回退地块坐标,value 为拉流地址
        var camera = rows.Single(r => r.GetProperty("name").GetString() == $"摄像机-{marker}");
        Assert.Equal("camera", camera.GetProperty("category").GetString());
        Assert.Equal("监控设备", camera.GetProperty("className").GetString());
        Assert.Equal(120.5, camera.GetProperty("lng").GetDouble());
        Assert.Equal(31.6, camera.GetProperty("lat").GetDouble());
        Assert.Equal($"rtsp://cam-{marker}", camera.GetProperty("value").GetString());

        // 控制器:自身坐标优先,带开关态与下发维度 id
        var control = rows.Single(r => r.GetProperty("name").GetString() == $"控制器开-{marker}");
        Assert.Equal("control", control.GetProperty("category").GetString());
        Assert.True(control.GetProperty("onOff").GetBoolean());
        Assert.Equal(ids.ControlOnId, control.GetProperty("deviceId").GetInt32());
        Assert.Equal(ids.CommId, control.GetProperty("commDeviceId").GetInt32());

        // 无任何坐标来源的传感器/控制器不参与打点
        Assert.DoesNotContain(rows, r => r.GetProperty("name").GetString() == $"无坐标传感-{marker}");
        Assert.DoesNotContain(rows, r => r.GetProperty("name").GetString() == $"无节点控制器-{marker}");
    }

    [Fact]
    public async Task 物联节点打点_按节点聚合展开传感器清单与类型推断()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedScreenGraphAsync(marker, $"粮油{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync("/api/industry-screen/map-nodes");
        Assert.True(body.Success, body.Message);
        var node = body.Data.EnumerateArray().Single(n => n.GetProperty("name").GetString() == $"气象站-{marker}");

        // 节点名含"气象"即判气象型;点位以地块编号标识;坐标取节点自身
        Assert.Equal("气象", node.GetProperty("nodeType").GetString());
        Assert.Equal($"地块-{marker}", node.GetProperty("plotName").GetString());
        Assert.Equal(120.55, node.GetProperty("lng").GetDouble());

        var sensors = node.GetProperty("sensors").EnumerateArray().ToList();
        var online = sensors.Single(s => s.GetProperty("name").GetString() == $"在线传感-{marker}");
        Assert.Equal(6.0, online.GetProperty("latest").GetDouble());
        Assert.Equal("℃", online.GetProperty("unit").GetString());
        Assert.NotEqual(JsonValueKind.Null, online.GetProperty("time").ValueKind);
        // 默认 24 小时时效:仅 30 天前读数的传感器不展示最新值
        var oldOnly = sensors.Single(s => s.GetProperty("name").GetString() == $"旧读数传感-{marker}");
        Assert.Equal(JsonValueKind.Null, oldOnly.GetProperty("latest").ValueKind);
    }

    [Fact]
    public async Task 物联节点打点_时效窗口0哨兵不限时效_超限与负数回落钳制()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedScreenGraphAsync(marker, $"茶果{marker}");
        var admin = await fixture.AdminAsync();

        async Task<double?> LatestOfOldSensorAsync(string extraQuery)
        {
            var body = await admin.GetEnvelopeAsync($"/api/industry-screen/map-nodes{extraQuery}");
            Assert.True(body.Success, body.Message);
            var node = body.Data.EnumerateArray().Single(n => n.GetProperty("name").GetString() == $"气象站-{marker}");
            var old = node.GetProperty("sensors").EnumerateArray()
                .Single(s => s.GetProperty("name").GetString() == $"旧读数传感-{marker}");
            return old.GetProperty("latest").ValueKind == JsonValueKind.Null
                ? null
                : old.GetProperty("latest").GetDouble();
        }

        // 0 哨兵 = 不限时效(工作台口径):30 天前读数可见
        Assert.Equal(4.0, await LatestOfOldSensorAsync("?maxAgeHours=0"));
        // 任意大窗口钳到 90 天上限:30 天前读数仍在窗口内可见
        Assert.Equal(4.0, await LatestOfOldSensorAsync("?maxAgeHours=100000"));
        // 负数回落默认 24 小时:旧读数不可见
        Assert.Null(await LatestOfOldSensorAsync("?maxAgeHours=-5"));
    }

    [Fact]
    public async Task 物联节点打点_基地过滤未命中为空()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"粮油{marker}");
        var admin = await fixture.AdminAsync();

        var hit = await admin.GetEnvelopeAsync($"/api/industry-screen/map-nodes?baseId={ids.BaseId}");
        Assert.True(hit.Success);
        Assert.Contains(hit.Data.EnumerateArray(), n => n.GetProperty("name").GetString() == $"气象站-{marker}");

        var miss = await admin.GetEnvelopeAsync("/api/industry-screen/map-nodes?baseId=999999");
        Assert.True(miss.Success);
        Assert.Empty(miss.Data.EnumerateArray());
    }

    [Fact]
    public async Task 农田配置_读取种业种子bounds与文件端点回退()
    {
        var admin = await fixture.AdminAsync();
        var body = await admin.GetEnvelopeAsync(
            $"/api/industry-screen/farmland-config?industry={Uri.EscapeDataString("种业")}");
        Assert.True(body.Success, body.Message);
        // settings 键缺 image 时回落约定文件端点(种业.avif 存在);bounds 取老 9927 实测角点种子
        Assert.Equal($"/api/industry-screen/farmland-image/{Uri.EscapeDataString("种业")}",
            body.Data.GetProperty("image").GetString());
        Assert.Equal([120.467737, 31.62949, 120.501082, 31.667914],
            body.Data.GetProperty("bounds").EnumerateArray().Select(b => b.GetDouble()).ToArray());
        Assert.Equal(JsonValueKind.Null, body.Data.GetProperty("blocks").ValueKind);

        // 无任何配置与文件的 default 键:全空,前端回退行政地图
        var defaultConfig = await admin.GetEnvelopeAsync("/api/industry-screen/farmland-config");
        Assert.True(defaultConfig.Success);
        Assert.Equal(JsonValueKind.Null, defaultConfig.Data.GetProperty("image").ValueKind);
        Assert.Equal(JsonValueKind.Null, defaultConfig.Data.GetProperty("bounds").ValueKind);

        var unknown = await admin.GetEnvelopeAsync(
            $"/api/industry-screen/farmland-config?industry={Uri.EscapeDataString("钢铁")}");
        Assert.False(unknown.Success);
        Assert.Equal("未知产业", unknown.Message);
    }

    [Fact]
    public async Task 农田配置_保存bounds即时生效且非法入参400()
    {
        var admin = await fixture.AdminAsync();
        var marker = ScreenSeedHelpers.NewMarker();

        var saved = await admin.PutEnvelopeAsync(
            "/api/industry-screen/farmland-config", new { industry = "花卉", bounds = new[] { 1.5, 2.5, 3.5, 4.5 } });
        Assert.True(saved.Success, saved.Message);

        var readBack = await admin.GetEnvelopeAsync(
            $"/api/industry-screen/farmland-config?industry={Uri.EscapeDataString("花卉")}");
        Assert.Equal([1.5, 2.5, 3.5, 4.5],
            readBack.Data.GetProperty("bounds").EnumerateArray().Select(b => b.GetDouble()).ToArray());

        // 西南角不小于东北角 → 400 且文案给出四元组约定
        var inverted = await admin.PutEnvelopeAsync(
            "/api/industry-screen/farmland-config", new { industry = "花卉", bounds = new[] { 3.0, 3.0, 1.0, 1.0 } });
        Assert.False(inverted.Success);
        Assert.Contains("bounds", inverted.Message);

        // 长度不为 4 → 同款 400
        var shortBounds = await admin.PutEnvelopeAsync(
            "/api/industry-screen/farmland-config", new { industry = "花卉", bounds = new[] { 1.0, 2.0, 3.0 } });
        Assert.False(shortBounds.Success);

        // 产业白名单外 → 未知产业
        var unknown = await admin.PutEnvelopeAsync(
            "/api/industry-screen/farmland-config", new { industry = "钢铁", bounds = new[] { 1.0, 2.0, 3.0, 4.0 } });
        Assert.False(unknown.Success);
        Assert.Equal("未知产业", unknown.Message);
    }

    [Fact]
    public async Task 农田底图文件_配置产业200越界产业404()
    {
        var admin = await fixture.AdminAsync();

        var exists = await admin.GetAsync($"/api/industry-screen/farmland-image/{Uri.EscapeDataString("粮油")}");
        Assert.Equal(HttpStatusCode.OK, exists.StatusCode);
        Assert.True((await exists.Content.ReadAsByteArrayAsync()).Length > 0);

        var missing = await admin.GetAsync($"/api/industry-screen/farmland-image/{Uri.EscapeDataString("钢铁")}");
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);

        // 田块边界 GeoJSON 从未随种子提供 → 404(前端不画边界)
        var blocks = await admin.GetAsync($"/api/industry-screen/farmland-blocks/{Uri.EscapeDataString("粮油")}");
        Assert.Equal(HttpStatusCode.NotFound, blocks.StatusCode);
    }

    [Fact]
    public async Task 大屏读端点_匿名401_无权限码403()
    {
        var anon = fixture.NewSessionClient();
        var unauthorized = await anon.GetAsync("/api/industry-screen/environment");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);

        var marker = ScreenSeedHelpers.NewMarker();
        var noPerm = await fixture.CreateScopedUserAsync(marker, []);
        var forbidden = await noPerm.GetAsync("/api/industry-screen/environment");
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
    }

    private static JsonElement FindRow(List<JsonElement> rows, string name) =>
        rows.Single(r => r.GetProperty("name").GetString() == name);
}
