using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Domain.Archive;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Domain.Census;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 大屏/设备域集成测试的种子助手(2026-09-30 覆盖率批次 S1):
/// 读数流水/在线态/坐标等运行态字段台账 API 不可写,直插库是纪律允许的唯一途径;
/// 逐用例独立 marker 种子互不串数;聚合类断言一律配唯一产业过滤或前后差值,免受共存数据污染。
/// </summary>
public static class ScreenSeedHelpers
{
    /// <summary>
    /// 共享 Host 的管理员会话(进程级复用):管理端 /api/auth/login 有 30 次/分/IP 限流档
    /// (Program.cs 硬编码,测试配置改不动),逐用例登录必撞 429——同一会话罐跨用例复用,
    /// 全量只登一次;集合内用例串行,无并发竞争。
    /// </summary>
    private static SessionClient? sharedAdmin;

    public static async Task<SessionClient> AdminAsync(this ServerFixture fixture) =>
        sharedAdmin ??= await fixture.AdminClientAsync();

    public sealed record ScreenGraphIds(
        int BaseId,
        int PlotId,
        int CommId,
        int SensorOnlineId,
        int SensorOfflineId,
        int SensorAlarmNoCoordId,
        int SensorDisabledId,
        int SensorUnitFallbackId,
        int SensorOldReadingOnlyId,
        int ControlOnId,
        int ControlOffId,
        int ControlDisabledId,
        int ControlNoCommId,
        int CameraId)
    {
        /// <summary>端到端断言用的 marker(与种子名后缀一致,可从响应里精确定位本用例的行)。</summary>
        public string Marker { get; init; } = string.Empty;
    }

    /// <summary>
    /// 直插一套完整大屏底料:基地(指定产业)+ 地块 + 通讯节点 + 五类传感器(在线/离线/无坐标报警/
    /// 禁用/单位走类别回退)+ 四台控制器(开/关/禁用/无节点)+ 摄像机 + 近期读数(在线传感 3 点、
    /// 旧读数传感 30 天前 1 点)+ 本月 2 条/上月 1 条告警。所有实体名带 marker,告警开关全部关闭
    /// (免得后台评估器生成计划外告警污染计数)。
    /// </summary>
    public static async Task<ScreenGraphIds> SeedScreenGraphAsync(
        this ServerFixture fixture, string marker, string industry)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var now = Infrastructure.BeijingClock.Now;

        var classA = new DeviceClass { Name = $"类别-{marker}", DataUnit = "6", CreateTime = now };
        var classB = new DeviceClass { Name = $"类别B-{marker}", DataUnit = "6", CreateTime = now };
        var modelSensor = new DeviceModel
        {
            Name = $"型号-{marker}", Category = DeviceCategory.Sensor,
            DataUnit = "1", Class = classA, CreateTime = now,
        };
        var modelFallback = new DeviceModel
        {
            Name = $"型号回退-{marker}", Category = DeviceCategory.Sensor,
            DataUnit = null, Class = classB, CreateTime = now,
        };
        var modelControl = new DeviceModel { Name = $"控制器型号-{marker}", Category = DeviceCategory.Controller, CreateTime = now };
        var modelCamera = new DeviceModel { Name = $"摄像机型号-{marker}", Category = DeviceCategory.Camera, CreateTime = now };
        var baseRow = new Base { Name = $"基地-{marker}", Industry = industry, CreateTime = now };
        var plot = new Plot
        {
            Base = baseRow, Name = $"地块-{marker}", CenterLng = 120.5, CenterLat = 31.6, CreateTime = now,
        };
        var comm = new CommDevice
        {
            Code = $"C-{marker}", Name = $"气象站-{marker}", Model = modelCamera,
            Base = baseRow, Longitude = 120.55, Latitude = 31.65, CreateTime = now,
        };
        var dvr = new Dvr { Name = $"录像机-{marker}", Model = modelCamera, Base = baseRow, CreateTime = now };
        var camera = new Camera
        {
            Name = $"摄像机-{marker}", Model = modelCamera, Dvr = dvr, Plot = plot,
            VideoUrl = $"rtsp://cam-{marker}", CreateTime = now,
        };

        var sensorOnline = new Sensor
        {
            Code = $"S1-{marker}", Name = $"在线传感-{marker}", Model = modelSensor, CommDevice = comm,
            Plot = plot, OnlineState = DeviceOnlineState.Online, UpLimit = 10, DownLimit = 0,
            AlertEnabled = false, CreateTime = now,
        };
        var sensorOffline = new Sensor
        {
            Code = $"S2-{marker}", Name = $"离线传感-{marker}", Model = modelSensor, CommDevice = comm,
            Plot = plot, OnlineState = DeviceOnlineState.Offline, AlertEnabled = false, CreateTime = now,
        };
        var sensorAlarmNoCoord = new Sensor
        {
            Code = $"S3-{marker}", Name = $"无坐标传感-{marker}", Model = modelSensor,
            OnlineState = DeviceOnlineState.Alarm, AlertEnabled = false, CreateTime = now,
        };
        var sensorDisabled = new Sensor
        {
            Code = $"S4-{marker}", Name = $"禁用传感-{marker}", Model = modelSensor, CommDevice = comm,
            Plot = plot, State = false, AlertEnabled = false, CreateTime = now,
        };
        var sensorUnitFallback = new Sensor
        {
            Code = $"S5-{marker}", Name = $"单位回退传感-{marker}", Model = modelFallback, CommDevice = comm,
            Plot = plot, OnlineState = DeviceOnlineState.Online, AlertEnabled = false, CreateTime = now,
        };
        var sensorOldOnly = new Sensor
        {
            Code = $"S6-{marker}", Name = $"旧读数传感-{marker}", Model = modelSensor, CommDevice = comm,
            Plot = plot, OnlineState = DeviceOnlineState.Online, AlertEnabled = false, CreateTime = now,
        };

        var controlOn = new ControlDevice
        {
            Code = $"K1-{marker}", Name = $"控制器开-{marker}", Model = modelControl, CommDevice = comm,
            Plot = plot, OnOff = true, Longitude = 120.51, Latitude = 31.61,
            TravelOperation = "开/关/停", CreateTime = now,
        };
        var controlOff = new ControlDevice
        {
            Code = $"K2-{marker}", Name = $"控制器关-{marker}", Model = modelControl, CommDevice = comm,
            Plot = plot, OnOff = false, CreateTime = now,
        };
        var controlDisabled = new ControlDevice
        {
            Code = $"K3-{marker}", Name = $"禁用控制器-{marker}", Model = modelControl, CommDevice = comm,
            Plot = plot, State = false, CreateTime = now,
        };
        var controlNoComm = new ControlDevice
        {
            Code = $"K4-{marker}", Name = $"无节点控制器-{marker}", Model = modelControl, CreateTime = now,
        };

        db.SensorReadings.AddRange(
            new SensorReading { Sensor = sensorOnline, RecordedAt = now.AddHours(-2), Value = 5.0 },
            new SensorReading { Sensor = sensorOnline, RecordedAt = now.AddMinutes(-50), Value = 7.0 },
            new SensorReading { Sensor = sensorOnline, RecordedAt = now.AddMinutes(-30), Value = 6.0 },
            new SensorReading { Sensor = sensorOldOnly, RecordedAt = now.AddDays(-30), Value = 4.0 });
        db.AddRange(classA, classB, modelSensor, modelFallback, modelControl, modelCamera,
            baseRow, plot, comm, dvr, camera,
            sensorOnline, sensorOffline, sensorAlarmNoCoord, sensorDisabled, sensorUnitFallback, sensorOldOnly,
            controlOn, controlOff, controlDisabled, controlNoComm);
        await db.SaveChangesAsync();

        // 告警目标 TargetId 是无导航的多态快照,须在设备落库拿到真实 Id 后再插
        db.AlertEvents.AddRange(
            new AlertEvent
            {
                TargetType = AlertTargetType.Sensor, TargetId = sensorOnline.Id, TargetName = sensorOnline.Name,
                AlertType = AlertType.OverUpper, Value = 11, Threshold = 10, OccurredAt = now.AddHours(-1),
            },
            new AlertEvent
            {
                TargetType = AlertTargetType.Sensor, TargetId = sensorOnline.Id, TargetName = sensorOnline.Name,
                AlertType = AlertType.OverUpper, Value = 12, Threshold = 10, OccurredAt = now.AddHours(-2),
            },
            new AlertEvent
            {
                TargetType = AlertTargetType.Controller, TargetId = controlOn.Id, TargetName = controlOn.Name,
                AlertType = AlertType.OverUpper, OccurredAt = now.AddMonths(-1),
            });
        await db.SaveChangesAsync();

        return new ScreenGraphIds(
            baseRow.Id, plot.Id, comm.Id,
            sensorOnline.Id, sensorOffline.Id, sensorAlarmNoCoord.Id, sensorDisabled.Id,
            sensorUnitFallback.Id, sensorOldOnly.Id,
            controlOn.Id, controlOff.Id, controlDisabled.Id, controlNoComm.Id, camera.Id)
        {
            Marker = marker,
        };
    }

    /// <summary>
    /// 品种普查底料(种植种类占比专用):粮油(数字码 1)下水稻 100+50、玉米 30、无品种 9,
    /// 另插一条蔬菜(数字码 2)的水稻 500。产业字典种子默认 ["",粮油,蔬菜,…],中文参数反查即命中码。
    /// </summary>
    public static async Task SeedVarietySurveyAsync(this ServerFixture fixture, string marker, bool includeUncategorized = false)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var now = Infrastructure.BeijingClock.Now;
        var rice = new CensusPlantItem { Name = $"水稻-{marker}", CreateTime = now };
        var corn = new CensusPlantItem { Name = $"玉米-{marker}", CreateTime = now };
        db.AddRange(rice, corn);
        await db.SaveChangesAsync();
        db.CensusVarietySurveys.AddRange(
            new CensusVarietySurvey { PlantItemId = rice.Id, Industry = "1", Area = 100, State = true, CreateTime = now },
            new CensusVarietySurvey { PlantItemId = rice.Id, Industry = "1", Area = 50, State = true, CreateTime = now },
            new CensusVarietySurvey { PlantItemId = corn.Id, Industry = "1", Area = 30, State = true, CreateTime = now },
            new CensusVarietySurvey { PlantItemId = rice.Id, Industry = "2", Area = 500, State = true, CreateTime = now });
        if (includeUncategorized)
            db.CensusVarietySurveys.Add(new CensusVarietySurvey { Industry = "1", Area = 9, State = true, CreateTime = now });
        await db.SaveChangesAsync();
    }

    /// <summary>
    /// 经 API 造一个非全域账号:专属角色(指定权限叶码,可空)+ 可选基地关联,返回已登录会话。
    /// 口径与 LedgerCrudIntegrationTests 的数据范围用例一致。
    /// 会话按 (权限码集, 基地集) 签名进程级复用:管理端 /api/auth/login 是 30 次/分/IP 硬限流档
    /// (Program.cs 固定值),全量套跑会撞 429——相同权限与基地组合的用例共享同一会话。
    /// </summary>
    private static readonly Dictionary<string, SessionClient> ScopedUserCache = new();

    /// <summary>
    /// 作用域账号专用隔离 Host(同库另起一个 Host,限流器独立):
    /// 管理端 /api/auth/login 是 30 次/分/IP 硬限流档(Program.cs 固定值),全量套跑下
    /// 共享 Host 的登录预算很紧——作用域账号的登录与后续业务请求全部走隔离 Host(同一数据库),
    /// 不占共享 Host 预算,也免 429 串扰既有用例。
    /// </summary>
    private static WebApplicationFactory<Program>? scopedHostFactory;

    private static WebApplicationFactory<Program> ScopedHostFactory(ServerFixture fixture) =>
        scopedHostFactory ??= new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("ConnectionStrings:Default", fixture.ConnectionString);
            b.UseSetting("XsBigData:BootstrapAdminPassword", ServerFixture.AdminPassword);
        });

    public static async Task<SessionClient> CreateScopedUserAsync(
        this ServerFixture fixture, string marker, string[] perms, int[]? baseIds = null)
    {
        var cacheKey = $"{string.Join(',', perms)}|{(baseIds is null ? string.Empty : string.Join(',', baseIds))}";
        if (ScopedUserCache.TryGetValue(cacheKey, out var cached))
        {
            return cached;
        }

        var admin = await fixture.AdminAsync();
        var role = await admin.PostEnvelopeAsync(
            "/api/roles", new { name = $"大屏角色-{marker}", state = true, dataScopeAll = false });
        Assert.True(role.Success, role.Message);
        var roleId = role.Data.GetInt32();
        if (perms.Length > 0)
        {
            var menuIds = await admin.FindMenuIdsByPermsAsync(perms);
            Assert.True((await admin.PutEnvelopeAsync($"/api/roles/{roleId}/menus", new { menuIds })).Success);
        }

        var username = $"scr-{marker}";
        var created = await admin.PostEnvelopeAsync(
            "/api/users", new { username, displayName = "大屏测试员", password = ServerFixture.AdminPassword });
        Assert.True(created.Success, created.Message);
        var users = await admin.GetEnvelopeAsync($"/api/users?page=1&pageSize=100&keyword={Uri.EscapeDataString(username)}");
        Assert.True(users.Success);
        var userId = 0;
        foreach (var item in users.Data.GetProperty("items").EnumerateArray())
        {
            if (item.GetProperty("username").GetString() == username)
            {
                userId = item.GetProperty("id").GetInt32();
            }
        }

        Assert.True(userId > 0, "新建大屏测试账号未出现在用户列表");
        Assert.True((await admin.PutEnvelopeAsync($"/api/users/{userId}/roles", new { roleIds = new[] { roleId } })).Success);
        if (baseIds is { Length: > 0 })
        {
            Assert.True((await admin.PutEnvelopeAsync($"/api/users/{userId}/bases", new { baseIds })).Success);
        }

        var client = await fixture.LoginAsync(
            new SessionClient(ScopedHostFactory(fixture).CreateClient(
                new WebApplicationFactoryClientOptions { HandleCookies = false })),
            username, ServerFixture.AdminPassword);
        ScopedUserCache[cacheKey] = client;
        return client;
    }

    private static int? foreignBaseId;

    /// <summary>
    /// 越权对照基地(进程级共享):空的普通基地,越权用例的非全域账号只关联它,
    /// 从而对任何用例自己铺底的设备不可见。共享一份可让多类越权用例复用同一缓存会话。
    /// </summary>
    public static async Task<int> ForeignBaseIdAsync(this ServerFixture fixture)
    {
        if (foreignBaseId is { } id)
        {
            return id;
        }

        var admin = await fixture.AdminAsync();
        var created = await admin.PostEnvelopeAsync(
            "/api/bases", new { name = $"越权对照基地-{Guid.NewGuid():N}"[..24] });
        Assert.True(created.Success, created.Message);
        foreignBaseId = created.Data.GetInt32();
        return foreignBaseId.Value;
    }

    /// <summary>
    /// 新鲜度专用底料(审查修复 2026-12-10 P2-3):一个基地 + 一台传感器,读数时刻由参数定死。
    /// <paramref name="readingAge"/> 为 null 表示不插任何读数(从未上报);
    /// 其余值按"距今时长"落一条读数,用于分别构造滞后(>6h)、超窗口(>7d)、正常三态。
    /// 告警开关关闭,免得后台评估器生成计划外告警。
    /// </summary>
    public static async Task<(int BaseId, int SensorId)> SeedFreshnessBaseAsync(
        this ServerFixture fixture, string marker, TimeSpan? readingAge)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var now = Infrastructure.BeijingClock.Now;

        var deviceClass = new DeviceClass { Name = $"新鲜类别-{marker}", DataUnit = "6", CreateTime = now };
        var model = new DeviceModel
        {
            Name = $"新鲜型号-{marker}", Category = DeviceCategory.Sensor,
            DataUnit = "1", Class = deviceClass, CreateTime = now,
        };
        var baseRow = new Base { Name = $"新鲜基地-{marker}", Industry = $"新鲜{marker}", CreateTime = now };
        var comm = new CommDevice
        {
            Code = $"F-{marker}", Name = $"新鲜节点-{marker}", Model = model, Base = baseRow, CreateTime = now,
        };
        var sensor = new Sensor
        {
            Code = $"F-{marker}", Name = $"新鲜传感-{marker}", Model = model, CommDevice = comm,
            OnlineState = DeviceOnlineState.Online, AlertEnabled = false, CreateTime = now,
        };
        db.AddRange(deviceClass, model, baseRow, comm, sensor);
        await db.SaveChangesAsync();

        if (readingAge is { } age)
        {
            db.SensorReadings.Add(new SensorReading
            {
                SensorId = sensor.Id, RecordedAt = now - age, Value = 1.0,
            });
            await db.SaveChangesAsync();
        }

        return (baseRow.Id, sensor.Id);
    }

    /// <summary>取 8 位十六进制 marker(用户名 ≤ 50、唯一性足够)。</summary>
    public static string NewMarker() => Guid.NewGuid().ToString("N")[..8];
}
