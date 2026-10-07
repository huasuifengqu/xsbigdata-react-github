using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.IndustryScreen;

/// <summary>
/// 产业大屏子页·地图部分(审查 A-4/2026-10-07 自 IndustryScreenEndpoints 纯机械拆分:
/// 路由字符串/HTTP 方法/行为/响应契约一字不改,仅挪代码):map-points 设备打点 + map-nodes 物联节点打点。
/// 注册不自立 MapGroup(主文件 MapIndustryScreenEndpoints 统一建组后经 MapRoutes 挂载,
/// 保持目录级路由清单与拆分前逐字一致;与 M-2 自立 Map 入口的先例仅注册入口形态不同)。
/// </summary>
internal static class IndustryScreenMapEndpoints
{
    /// <summary>路由挂载(组与前缀由 IndustryScreenEndpoints 统一声明,标签随之继承)。</summary>
    internal static void MapRoutes(IEndpointRouteBuilder group)
    {
        group.MapGet("/map-points", MapPointsAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<MapPointRow>>()
            .WithDataScopeEnforced();
        group.MapGet("/map-nodes", MapNodesAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<MapNodeRow>>()
            .WithDataScopeEnforced();
    }

    /// <summary>
    /// 地图打点:启用且可定位的传感器(带类别/在线状态)、摄像机与控制器(带开关态,灌溉 tab)。
    /// 坐标优先取设备自身(老库回填的 BD-09 安装坐标),地块坐标兜底——老库地块坐标多为占位值不可用。
    /// 传感器无自身坐标,经其通讯节点(老版物联打点主体)取坐标。老版中栏为"物联/监控/灌溉/无人农机"多 tab 轮播。
    /// </summary>
    private static async Task<IResult> MapPointsAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, ILoggerFactory loggerFactory,
        CancellationToken ct, string? industry = null)
    {
        // 产业过滤口径(老版各产业页只展示对应基地范围内的设备):传感器/控制器看通讯节点的基地,
        // 摄像机看地块的基地;未挂基地的设备在过滤态不显示。Base.Industry 存中文名,直接与参数比对。
        // 数据范围过滤(权威链):传感器/控制器沿通讯节点,摄像机沿录像机(与台账口径一致)。
        var dataScope = await scopeCtx.GetAsync(ct);
        var sensorScope = dataScope.ToPredicate<Sensor>(s => (int?)s.CommDevice!.BaseId);
        var controlScope = dataScope.ToPredicate<ControlDevice>(c => (int?)c.CommDevice!.BaseId);
        var cameraScope = dataScope.ToPredicate<Camera>(c => (int?)c.Dvr!.BaseId);

        // 平铺查询后在内存合并坐标优先级:EF 对多层可空 coalesce 的嵌套翻译易碎,且行数有限(百级)
        IQueryable<Sensor> sensorSource = db.Sensors.AsNoTracking().Where(s => s.State);
        if (sensorScope is { } ss)
        {
            sensorSource = sensorSource.Where(ss);
        }

        // 审查 2026-09-08 A-14:产业过滤下推到各源查询,不再整表物化后内存过滤
        if (industry is not null)
        {
            sensorSource = sensorSource.Where(s => s.CommDevice != null && s.CommDevice.Base != null
                && s.CommDevice.Base.Industry != null && s.CommDevice.Base.Industry.Contains(industry));
        }

        // 安全审查 P1(2026-09-12):打点行数硬上限(正常量级为百级,此为 runaway 防线);
        // 审查 2026-09-28:三处 Take 前补 Id 稳定排序——无 ORDER BY 的截断结果不确定(打点随机漂移)
        const int mapPointCap = 5_000;
        var sensors = await sensorSource
            .OrderBy(s => s.Id)
            .Take(mapPointCap)
            .Select(s => new
            {
                s.Name,
                ClassName = s.Model != null && s.Model.Class != null ? s.Model.Class.Name : null,
                Online = s.OnlineState.ToString(),
                Lng = s.CommDevice != null ? s.CommDevice.Longitude : null,
                Lat = s.CommDevice != null ? s.CommDevice.Latitude : null,
                PlotLng = s.Plot != null ? s.Plot.CenterLng : null,
                PlotLat = s.Plot != null ? s.Plot.CenterLat : null,
                BaseIndustry = s.CommDevice != null && s.CommDevice.Base != null ? s.CommDevice.Base.Industry : null,
            })
            .ToListAsync(ct);

        IQueryable<Camera> cameraSource = db.Cameras.AsNoTracking().Where(c => c.State);
        if (cameraScope is { } cs)
        {
            cameraSource = cameraSource.Where(cs);
        }

        // 审查 A-14:同传感器,产业过滤下推
        if (industry is not null)
        {
            cameraSource = cameraSource.Where(c => c.Plot != null && c.Plot.Base != null
                && c.Plot.Base.Industry != null && c.Plot.Base.Industry.Contains(industry));
        }

        var cameras = await cameraSource
            .OrderBy(c => c.Id)
            .Take(mapPointCap)
            .Select(c => new
            {
                c.Name,
                c.VideoUrl,
                Lng = c.Longitude,
                Lat = c.Latitude,
                PlotLng = c.Plot != null ? c.Plot.CenterLng : null,
                PlotLat = c.Plot != null ? c.Plot.CenterLat : null,
                BaseIndustry = c.Plot != null && c.Plot.Base != null ? c.Plot.Base.Industry : null,
            })
            .ToListAsync(ct);

        IQueryable<ControlDevice> controlSource = db.ControlDevices.AsNoTracking().Where(c => c.State);
        if (controlScope is { } ctrlScope)
        {
            controlSource = controlSource.Where(ctrlScope);
        }

        // 审查 A-14:同传感器,产业过滤下推
        if (industry is not null)
        {
            controlSource = controlSource.Where(c => c.CommDevice != null && c.CommDevice.Base != null
                && c.CommDevice.Base.Industry != null && c.CommDevice.Base.Industry.Contains(industry));
        }

        var controls = await controlSource
            .OrderBy(c => c.Id)
            .Take(mapPointCap)
            .Select(c => new
            {
                c.Name,
                ModelName = c.Model != null ? c.Model.Name : null,
                c.Id,
                c.CommDeviceId,
                c.OnOff,
                Lng = c.Longitude,
                Lat = c.Latitude,
                PlotLng = c.Plot != null ? c.Plot.CenterLng : null,
                PlotLat = c.Plot != null ? c.Plot.CenterLat : null,
                BaseIndustry = c.CommDevice != null && c.CommDevice.Base != null ? c.CommDevice.Base.Industry : null,
            })
            .ToListAsync(ct);

        // 截断感知:任一来源行数触顶说明设备量超出防线,打点已不完整,留痕提示(含端点与上限值)
        var truncated = new List<string>();
        if (sensors.Count == mapPointCap)
        {
            truncated.Add("sensors");
        }

        if (cameras.Count == mapPointCap)
        {
            truncated.Add("cameras");
        }

        if (controls.Count == mapPointCap)
        {
            truncated.Add("controls");
        }

        // 日志类别保持原值 IndustryScreenEndpoints(纯机械搬移,不换类别)
        if (truncated.Count > 0)
        {
            loggerFactory.CreateLogger(typeof(IndustryScreenEndpoints)).LogWarning(
                "地图打点行数触达上限({Cap}),以下来源结果已截断:{Sources}(/api/industry-screen/map-points)",
                mapPointCap, string.Join(",", truncated));
        }

        // 审查 A-14:产业过滤已下推到源查询,内存过滤删除

        // 定位提取(Where 守卫内完成空值收敛,避免对可空值类型取 .Value 触发 CS8629)
        static (double, double)? Locate(double? a, double? b, double? c, double? d)
        {
            var lng = a ?? c;
            var lat = b ?? d;
            return lng != null && lat != null ? (lng.Value, lat.Value) : null;
        }

        var sensorPoints = sensors
            .Select(s => (Row: s, Pos: Locate(s.Lng, s.Lat, s.PlotLng, s.PlotLat)))
            .Where(s => s.Pos != null)
            .Select(s => new MapPointRow("sensor", s.Row.Name, s.Row.ClassName, s.Pos!.Value.Item1, s.Pos!.Value.Item2, s.Row.Online, null))
            .ToList();

        var cameraPoints = cameras
            .Select(c => (Row: c, Pos: Locate(c.Lng, c.Lat, c.PlotLng, c.PlotLat)))
            .Where(c => c.Pos != null)
            .Select(c => new MapPointRow("camera", c.Row.Name, "监控设备", c.Pos!.Value.Item1, c.Pos!.Value.Item2, null, c.Row.VideoUrl))
            .ToList();

        var controlPoints = controls
            .Select(c => (Row: c, Pos: Locate(c.Lng, c.Lat, c.PlotLng, c.PlotLat)))
            .Where(c => c.Pos != null)
            .Select(c => new MapPointRow("control", c.Row.Name, c.Row.ModelName, c.Pos!.Value.Item1, c.Pos!.Value.Item2, null, null, c.Row.OnOff, c.Row.Id, c.Row.CommDeviceId))
            .ToList();


        return Results.Ok(ApiResponse<IReadOnlyList<MapPointRow>>.Ok(sensorPoints.Concat(cameraPoints).Concat(controlPoints).ToList()));
    }

    /// <summary>
    /// 物联节点打点(原版 9927 物联 tab 行为:按通讯节点聚合,一节点一图标,点击展开节点内传感器清单)。
    /// 节点类型按名称语义推断(墒情/土壤→土壤,气象→气象站,水质→水质),替代老版硬编码 commuId 区间;
    /// 节点按基地主导产业过滤(原版粮油页即只打粮油基地的节点)。
    /// maxAgeHours:最新读数回看窗口,默认 24;0 表示不限时效(工作台"实时监控"取最近一条历史上报,老版 reportVal 口径)。
    /// 安全审查 M-6(2026-09-10):非零窗口钳到 90 天上限——任意大值会让 DISTINCT ON 扫描全部月分区,
    /// 反复调用放大 DB 负载;负数回落默认 24。0 哨兵为工作台的显式口径(前端注释在案)而保留,
    /// 数据可见性仍由基地范围谓词约束。
    /// </summary>
    private static async Task<IResult> MapNodesAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct, string? industry = null, int maxAgeHours = 24, int? baseId = null)
    {
        // 台账 Base.Industry 沿老库迁移口径存中文名(如"粮油"),与中文产业参数直接比对;
        // 一园多产业以逗号分隔(古来承山堂="茶果,中药"),故用包含匹配。
        // 按基地数据范围过滤(节点直接挂基地);与调用方显式传的 baseId 叠加
        IQueryable<CommDevice> nodeSource = db.CommDevices.AsNoTracking()
            .Where(c => c.State && c.Longitude != null && c.Latitude != null && c.Sensors.Any(s => s.State))
            .Where(c => industry == null || (c.Base != null && c.Base.Industry != null && c.Base.Industry.Contains(industry)))
            .Where(c => baseId == null || c.BaseId == baseId);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<CommDevice>(c => (int?)c.BaseId) is { } inScope)
        {
            nodeSource = nodeSource.Where(inScope);
        }

        // 安全审查 P1(2026-09-12):节点物化行数硬上限(含嵌套传感器清单)
        var nodes = await nodeSource
            .OrderBy(c => c.SortOrder).ThenBy(c => c.Id)
            .Take(2_000)
            // 审查修复 2026-10-07 P-7:投影内嵌传感器集合导航,单查询模式行数按 节点×传感器
            // 笛卡尔复制——拆查询,每集合一趟往返(与 UserEndpoints R-2 同款)
            .AsSplitQuery()
            .Select(c => new
            {
                c.Name,
                c.Longitude,
                c.Latitude,
                Sensors = c.Sensors
                    .OrderBy(s => s.SortOrder).ThenBy(s => s.Id)
                    .Select(s => new
                    {
                        s.Id,
                        s.Name,
                        PlotName = s.Plot != null ? s.Plot.Name : null,
                        ClassName = s.Model != null && s.Model.Class != null ? s.Model.Class.Name : null,
                        Unit = s.Model != null && s.Model.DataUnit != null
                            ? s.Model.DataUnit
                            : (s.Model != null && s.Model.Class != null ? s.Model.Class.DataUnit : null),
                        Online = s.OnlineState.ToString(),
                    })
                    .ToList(),
            })
            .ToListAsync(ct);

        // 节点下全部传感器的最新读数(一条 DISTINCT ON 批量取,悬停/点击即展示节点内各传感器实时值)
        var sensorIds = nodes.SelectMany(c => c.Sensors).Select(s => s.Id).ToList();
        // 坑:原生 SQL 的 DateTime/now() 走 timestamptz 推断与会话时区,统一应用侧文本 + ::timestamp;
        // SqlQuery 插值一律参数化,不能拼 SQL 片段,故"不限时效"用哨兵日期表达
        var lookbackHours = maxAgeHours switch
        {
            < 0 => 24,
            0 => 0,
            _ => Math.Min(maxAgeHours, 24 * 90), // M-6:回看上限 90 天,防任意大窗口全分区扫描
        };
        var sinceText = lookbackHours > 0
            ? Infrastructure.BeijingClock.Now.AddHours(-lookbackHours).ToString("yyyy-MM-dd HH:mm:ss")
            : "1900-01-01 00:00:00";
        var latestById = new Dictionary<int, (double Value, DateTime Time)>();
        if (sensorIds.Count > 0)
        {

            var latest = await db.Database.SqlQuery<Infrastructure.LatestReading>($"""
                SELECT DISTINCT ON (r.sensor_id)
                       r.sensor_id,
                       r.value,
                       r.recorded_at
                FROM sensor_readings r
                WHERE r.sensor_id = ANY({sensorIds})
                    AND r.recorded_at >= {sinceText}::timestamp
                ORDER BY r.sensor_id, r.recorded_at DESC
                """).ToListAsync(ct);
            latestById = latest.ToDictionary(x => x.SensorId, x => (x.Value, x.RecordedAt));
        }

        var rows = nodes
            .Select(c => new
            {
                Node = c,
                // 点位以地块编号标识(节点下传感器集中在同一地块;多个地块用顿号连接)
                PlotName = string.Join("、", c.Sensors
                    .Select(s => s.PlotName)
                    .Where(n => !string.IsNullOrEmpty(n))
                    .Distinct()),
            })
            .Select(x => new MapNodeRow(
                x.Node.Name,
                x.PlotName,
                InferNodeType(x.Node.Name, x.Node.Sensors.Select(s => s.ClassName)),
                x.Node.Longitude ?? 0,
                x.Node.Latitude ?? 0,
                x.Node.Sensors
                    .Select(s => new NodeSensorRow(
                        s.Id,
                        s.Name,
                        s.ClassName,
                        s.Online,
                        latestById.TryGetValue(s.Id, out var v) ? v.Value : null,
                        IndustryScreenEndpoints.UnitText(s.Unit),
                        latestById.TryGetValue(s.Id, out var vt) ? vt.Time : null))
                    .ToList()))
            .ToList();

        return Results.Ok(ApiResponse<IReadOnlyList<MapNodeRow>>.Ok(rows));
    }

    /// <summary>节点类型推断(等价老版 commuId 区间规则的通用化:按节点名/下挂类别语义判型)。</summary>
    private static string InferNodeType(string nodeName, IEnumerable<string?> sensorClassNames)
    {
        if (nodeName.Contains("气象"))
        {
            return "气象";
        }

        if (nodeName.Contains("水质"))
        {
            return "水质";
        }

        if (nodeName.Contains("墒情") || nodeName.Contains("土壤"))
        {
            return "土壤";
        }

        // 节点名无语义时,取下挂传感器的主要类别归型(空气/光照类归气象,水类归水质)
        foreach (var className in sensorClassNames)
        {
            if (string.IsNullOrEmpty(className))
            {
                continue;
            }

            if (className.Contains("土壤"))
            {
                return "土壤";
            }

            if (className.Contains("水"))
            {
                return "水质";
            }

            if (className.Contains("空气") || className.Contains("光照") || className.Contains("气象"))
            {
                return "气象";
            }

            return className;
        }

        return "物联";
    }

    /// <summary>地图打点行(category: sensor/camera/control;online 仅传感器有;value: 传感器=最新读数,摄像机=拉流地址;onOff 仅控制器有)。</summary>
    public sealed record MapPointRow(
        string Category, string Name, string? ClassName,
        double Lng, double Lat, string? Online, string? Value,
        bool? OnOff = null, int? DeviceId = null, int? CommDeviceId = null);

    /// <summary>物联节点行(原版按通讯节点聚合打点,节点下挂多个传感器共用一个图标;plotName 为点位的地块编号标识)。</summary>
    public sealed record MapNodeRow(
        string Name, string PlotName, string NodeType, double Lng, double Lat, IReadOnlyList<NodeSensorRow> Sensors);

    /// <summary>物联节点下挂传感器摘要行(悬停/点击节点图标展开的清单,含 24h 内最新读数;Id 供历史曲线下钻)。</summary>
    public sealed record NodeSensorRow(
        int Id, string Name, string? ClassName, string Online, double? Latest, string? Unit, DateTime? Time);
}
