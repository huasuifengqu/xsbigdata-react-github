using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Features.Alerts;
using XsBigData.Api.Features.Settings;
using XsBigData.Api.Features.Statistics;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.IndustryScreen;

/// <summary>
/// 产业大屏子页(老版 9927 index_chanye_new_*.html 的复刻):从产业大屏底部产业图标进入,
/// 三栏布局——左(种植种类统计/设备状态统计/报警月统计) + 中(设备分布地图,前端复用
/// /api/device-screen/devices 打点) + 右(环境实时数据/水土数据月统计/设备远程控制只读清单)。
/// 口径(对老版 9930 存储过程 BI_zhongleizhanbi_ZZW 实证):只有"种植种类占比"按产业过滤
/// (读普查品种数据 yf_assortmentcensus_tbl);设备/告警类统计老版即为全量,不按产业过滤。
/// 设备远程控制:页面下发 → 落 control_logs → Migrator 的 ValveCommandRelayService 转发老库
/// yw_c_control_log_tbl(老采集机轮询消费) → 回读执行结果回写并联动 control_devices.on_off。
/// 命令维度为单个控制器 DeviceId(需 controller:control 权限);未关联通讯节点的控制器无法路由,回 409。
/// </summary>
public static class IndustryScreenEndpoints
{
    public static IEndpointRouteBuilder MapIndustryScreenEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/industry-screen").WithTags("产业大屏子页");

        group.MapGet("/variety-occupation", VarietyOccupationAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<NameValueRow>>();
        group.MapGet("/device-status", DeviceStatusAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<DeviceStatusRow>();
        group.MapGet("/alarm-monthly", AlarmMonthlyAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<MonthCountRow>>();
        group.MapGet("/environment", EnvironmentAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<SensorStatRow>>();
        group.MapGet("/soil-monthly", SoilMonthlyAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<SensorStatRow>>();
        group.MapGet("/control-devices", ControlDevicesAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<ControlDeviceRow>>();
        group.MapGet("/map-points", MapPointsAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<MapPointRow>>();
        group.MapGet("/map-nodes", MapNodesAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<MapNodeRow>>();
        // 通用产业子页"历史数据曲线"与灌溉阀门(查询/下发)已按职责拆分:
        // SensorHistoryEndpoints / ValveControlEndpoints(审查 M-2),在此不重复注册
        group.MapGet("/farmland-config", FarmlandConfigAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<object>();
        // 可视化标定:写 bounds(管理端权限,贴图对齐用)
        group.MapPut("/farmland-config", SaveFarmlandConfigAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope<object>();
        group.MapGet("/farmland-image/{industry}", FarmlandImageAsync).RequirePermission(AppPermissions.ScreenView)
            .Produces<byte[]>(StatusCodes.Status200OK, "application/octet-stream");
        group.MapGet("/farmland-blocks/{industry}", FarmlandBlocksAsync).RequirePermission(AppPermissions.ScreenView)
            .Produces<byte[]>(StatusCodes.Status200OK, "application/geo+json");
        return app;
    }

    /// <summary>安全审查 P1(2026-09-12):品种普查平铺物化的行数硬上限(防 runaway 全量拉内存)。</summary>
    private const int VarietySurveyRowCap = 10_000;

    /// <summary>种植种类占比:指定产业的品种普查按品种求和面积(饼图数据),industry 缺省全产业。</summary>
    private static async Task<IResult> VarietyOccupationAsync(
        IMemoryCache cache, XsBigDataDbContext db, IServiceScopeFactory scopeFactory,
        ILoggerFactory loggerFactory, CancellationToken ct, string? industry = null)
    {
        // 安全审查 P1(2026-09-12):饼图数据 5 分钟缓存(键=industry,结果不随用户数据范围变化,
        // 可安全共享);回源行数设硬上限。CacheEntryLoader 单飞 + 自建 scope,冷缓存并发不穿透
        var cacheKey = $"industry-screen:variety-occupation:{industry ?? "*"}";
        var items = await CacheEntryLoader.GetOrCreateAsync(
            cache, cacheKey, TimeSpan.FromMinutes(5),async (scopeFactory, ct) =>
        {
            using var scope = scopeFactory.CreateScope();
            var scopeDb = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            // 截断前先按 Id 稳定排序(审查 2026-09-28):无 ORDER BY 的 Take 结果不确定,饼图会随机漂移
            var query = scopeDb.CensusVarietySurveys.AsNoTracking()
                .Where(v => v.State)
                .OrderBy(v => v.Id)
                .Select(v => new { v.Industry, v.Area, PlantItemName = v.PlantItem != null ? v.PlantItem.Name : null });
            var effectiveIndustry = industry;
            if (!string.IsNullOrWhiteSpace(effectiveIndustry))
            {
                // 品种普查的 industry 沿老系统口径存数字码,中文过滤参数先反查码(未命中按原文过滤)
                var names = await IndustryDictionary.GetNamesAsync(cache, scopeFactory);
                query = query.Where(v => v.Industry == IndustryDictionary.ToCode(names, effectiveIndustry));
            }

            // 平铺查询后内存分组:导航属性 Join + GroupBy 的组合 EF 无法翻译(实测 500)
            var flat = await query.Take(VarietySurveyRowCap).ToListAsync(ct);
            // 截断感知:行数触顶说明数据量超出防线,占比只是近似值,留痕提示(低频缓存回源才可能触发)
            if (flat.Count == VarietySurveyRowCap)
            {
                loggerFactory.CreateLogger(typeof(IndustryScreenEndpoints)).LogWarning(
                    "品种普查行数触达上限({Cap}),占比结果已截断(/api/industry-screen/variety-occupation)", VarietySurveyRowCap);
            }

            return flat
                .GroupBy(v => v.PlantItemName ?? "未分类")
                .Select(g => new NameValueRow(g.Key, g.Sum(x => x.Area)))
                .OrderByDescending(x => x.Area)
                .ToList();
        }, scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyList<NameValueRow>>.Ok(items));
    }

    /// <summary>
    /// 设备状态统计(老版双环图口径:传感设备/控制设备的在线数与离线数)。
    /// 传感器按运行态 OnlineState 计在线;控制器实体无在线态,以启用近似(台账启停即运维可用性)。
    /// 产业参数按基地归属过滤:传感器/控制器沿其通讯节点的基地(与地图打点口径一致);
    /// 另按基地数据范围过滤(非全域只见关联集,全域选中基地则收窄)。
    /// </summary>
    /// <summary>产业归属过滤(一园多产业的基地按包含匹配,如古来承山堂="茶果,中药")。</summary>
    /// <remarks>审查 N-7(2026-09-09):原"产业归属"谓词在本方法内逐字拷贝 4 份,抽扩展方法收敛;
    /// EF 对导航链自动生成 NULL 判定,LIKE 对 NULL 行为天然为假,无需手写三级空判。</remarks>
    private static IQueryable<Sensor> InIndustry(this IQueryable<Sensor> q, string industry) =>
        q.Where(s => s.CommDevice!.Base!.Industry!.Contains(industry));

    private static IQueryable<ControlDevice> InIndustry(this IQueryable<ControlDevice> q, string industry) =>
        q.Where(c => c.CommDevice!.Base!.Industry!.Contains(industry));

    private static async Task<IResult> DeviceStatusAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct, string? industry = null)
    {
        var dataScope = await scopeCtx.GetAsync(ct);
        var sensorScope = dataScope.ToPredicate<Sensor>(s => (int?)s.CommDevice!.BaseId);
        var controlScope = dataScope.ToPredicate<ControlDevice>(c => (int?)c.CommDevice!.BaseId);

        var sensors = db.Sensors.Where(s => s.State);
        IQueryable<ControlDevice> controls = db.ControlDevices;
        if (!string.IsNullOrWhiteSpace(industry))
        {
            sensors = sensors.InIndustry(industry);
            controls = controls.InIndustry(industry);
        }

        if (sensorScope is { } ss)
        {
            sensors = sensors.Where(ss);
        }

        if (controlScope is { } cs)
        {
            controls = controls.Where(cs);
        }

        // 审查 N-7:4 次串行 CountAsync 合并为每实体一条条件聚合(GROUP BY 1 + COUNT(CASE)),
        // 大屏首屏高频路径的数据库往返从 4 次降到 2 次;离线口径不变(传感=启用但非 Online,控制=未启用)
        var sensorAgg = await sensors
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Online = g.Count(s => s.OnlineState == DeviceOnlineState.Online),
                Offline = g.Count(s => s.OnlineState != DeviceOnlineState.Online),
            })
            .SingleOrDefaultAsync(ct);
        var controlAgg = await controls
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Online = g.Count(c => c.State),
                Offline = g.Count(c => !c.State),
            })
            .SingleOrDefaultAsync(ct);

        var row = new DeviceStatusRow(
            SensorOnline: sensorAgg?.Online ?? 0,
            SensorOffline: sensorAgg?.Offline ?? 0,
            ControllerOnline: controlAgg?.Online ?? 0,
            ControllerOffline: controlAgg?.Offline ?? 0);
        return Results.Ok(ApiResponse<DeviceStatusRow>.Ok(row));
    }

    /// <summary>报警月统计:近 12 个月逐月告警数(空月补零,老版柱图口径)。</summary>
    /// <summary>
    /// 报警月统计(近 12 个月)。产业参数按基地归属过滤告警目标:
    /// 传感器类告警沿传感器的通讯节点基地,控制器类告警沿控制器的通讯节点基地;其余目标类不参与过滤。
    /// </summary>
    private static async Task<IResult> AlarmMonthlyAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct, string? industry = null)
    {
        var firstDay = new DateTime(Infrastructure.BeijingClock.Now.Year, Infrastructure.BeijingClock.Now.Month, 1).AddMonths(-11);
        var query = db.AlertEvents.AsNoTracking().Where(e => e.OccurredAt >= firstDay);
        if (AlertScopeFilter.Build(db, await scopeCtx.GetAsync(ct)) is { } scopePredicate)
        {
            query = query.Where(scopePredicate);
        }

        if (!string.IsNullOrWhiteSpace(industry))
        {
            // 产业过滤:审查 2026-09-08 A-14 用 EXISTS 子查询下推,
            // 不再物化传感器/控制器 id 列表拼巨型 IN(SQL 文本与计划缓存随设备量线性膨胀)
            query = query.Where(e =>
                (e.TargetType == AlertTargetType.Sensor && db.Sensors.Any(s => s.Id == e.TargetId
                    && s.CommDevice != null && s.CommDevice.Base != null && s.CommDevice.Base.Industry != null && s.CommDevice.Base.Industry.Contains(industry)))
                || (e.TargetType == AlertTargetType.Controller && db.ControlDevices.Any(c => c.Id == e.TargetId
                    && c.CommDevice != null && c.CommDevice.Base != null && c.CommDevice.Base.Industry != null && c.CommDevice.Base.Industry.Contains(industry))));
        }

        var grouped = await query
            .GroupBy(e => new { e.OccurredAt.Year, e.OccurredAt.Month })
            .Select(g => new { g.Key.Year, g.Key.Month, Count = g.Count() })
            .ToListAsync(ct);
        var byMonth = grouped.ToDictionary(g => (g.Year, g.Month), g => g.Count);

        var rows = new List<MonthCountRow>();
        for (var i = 0; i < 12; i++)
        {
            var month = firstDay.AddMonths(i);
            rows.Add(new MonthCountRow(
                $"{month.Year:0000}-{month.Month:00}",
                byMonth.TryGetValue((month.Year, month.Month), out var count) ? count : 0));
        }

        return Results.Ok(ApiResponse<IReadOnlyList<MonthCountRow>>.Ok(rows));
    }

    /// <summary>环境实时数据:全部启用传感器 近 24 小时 最大/最小/均值 + 最新一条(实时值)。按基地数据范围过滤。</summary>
    private static async Task<IResult> EnvironmentAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct) =>
        Results.Ok(ApiResponse<IReadOnlyList<SensorStatRow>>.Ok(
            await SensorStatRowsAsync(db, scopeCtx, Infrastructure.BeijingClock.Now.AddHours(-24), ct)));

    /// <summary>水土数据月统计:全部启用传感器 本自然月 最大/最小/均值 + 最新一条。按基地数据范围过滤。</summary>
    private static async Task<IResult> SoilMonthlyAsync(XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct)
    {
        var now = Infrastructure.BeijingClock.Now;
        return Results.Ok(ApiResponse<IReadOnlyList<SensorStatRow>>.Ok(
            await SensorStatRowsAsync(db, scopeCtx, new DateTime(now.Year, now.Month, 1), ct)));
    }

    /// <summary>逐传感器统计骨架:台账元数据 + 窗口聚合(max/min/avg) + DISTINCT ON 最新值,内存按 SensorId 对齐。</summary>
    private static async Task<List<SensorStatRow>> SensorStatRowsAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, DateTime since, CancellationToken ct)
    {
        IQueryable<Sensor> sensorsQuery = db.Sensors.AsNoTracking()
            .Where(s => s.State);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<Sensor>(s => (int?)s.CommDevice!.BaseId) is { } inScope)
        {
            sensorsQuery = sensorsQuery.Where(inScope);
        }

        var sensors = await sensorsQuery
            .OrderBy(s => s.SortOrder).ThenBy(s => s.Id)
            .Select(s => new SensorMeta(
                s.Id,
                s.Name,
                s.Model != null && s.Model.Class != null ? s.Model.Class.Name : null,
                s.Model != null && s.Model.DataUnit != null
                    ? s.Model.DataUnit
                    : (s.Model != null && s.Model.Class != null ? s.Model.Class.DataUnit : null)))
            .ToListAsync(ct);

        // 聚合窗口按范围内传感器收窄(分区裁剪 + 免做范围外统计);范围空则直接返回
        var scopedIds = sensors.Select(s => s.Id).ToList();
        if (scopedIds.Count == 0)
        {
            return [];
        }

        var sinceText = since.ToString("yyyy-MM-dd HH:mm:ss");
        // 坑(同 DeviceScreen):原生 SQL 的 DateTime 参数 Npgsql 按 timestamptz 推断,文本参数 + ::timestamp 绕开
        var stats = await db.SensorReadings.AsNoTracking()
            .Where(r => r.RecordedAt >= since && scopedIds.Contains(r.SensorId))
            .GroupBy(r => r.SensorId)
            .Select(g => new WindowStat(g.Key, g.Max(x => x.Value), g.Min(x => x.Value), g.Average(x => x.Value)))
            .ToListAsync(ct);
        var statById = stats.ToDictionary(x => x.SensorId);


        var latest = await db.Database.SqlQuery<LatestValueReading>($"""
            SELECT DISTINCT ON (r.sensor_id)
                   r.sensor_id,
                   r.value
            FROM sensor_readings r
            WHERE r.sensor_id = ANY({scopedIds})
              AND r.recorded_at >= {sinceText}::timestamp
            ORDER BY r.sensor_id, r.recorded_at DESC
            """).ToListAsync(ct);
        var latestById = latest.ToDictionary(x => x.SensorId, x => x.Value);

        return sensors.Select(s => new SensorStatRow(
            s.Name,
            s.ClassName,
            UnitText(s.Unit),
            latestById.TryGetValue(s.Id, out var latestValue) ? latestValue : null,
            statById.TryGetValue(s.Id, out var stMax) ? stMax.Max : null,
            statById.TryGetValue(s.Id, out var stMin) ? stMin.Min : null,
            statById.TryGetValue(s.Id, out var stAvg) ? stAvg.Avg : null)).ToList();
    }

    /// <summary>
    /// 老系统 YW-SJDW 单位字典码 → 单位文本(ys_parameter_tbl 的固化快照;老系统新增单位时在此补一行)。
    /// 台账/类别的 DataUnit 存的是该字典码,直接输出会显示成数字。
    /// (internal:SensorHistoryEndpoints 拆分文件共用)
    /// </summary>
    internal static string? UnitText(string? code) =>
        string.IsNullOrWhiteSpace(code)
            ? code
            : code.Trim() switch
            {
                "1" => "℃",
                "2" => "RH",
                "3" => "lux",
                "4" => "ppm",
                "5" => "", // PH 无量纲
                "6" => "%",
                "7" => "us/cm",
                "8" => "m/s",
                "9" => "度",
                "10" => "m",
                "11" => "hPa",
                "40" => "s",
                "42" => "us",
                "43" => "cm",
                "44" => "mg/L",
                "45" => "ug/m3",
                "46" => "v",
                "47" => "A",
                "48" => "mm",
                "49" => "NTU",
                _ => code,
            };

    /// <summary>台账启停计数(五类实体共用 ILedgerEntity 接口)。</summary>
    private static Task<int> CountAsync<TEntity>(
        IQueryable<TEntity> query, bool enabled, CancellationToken ct)
        where TEntity : class, Domain.Device.ILedgerEntity =>
        query.Where(e => e.State == enabled).CountAsync(ct);

    /// <summary>种植种类占比行(饼图)。</summary>
    public sealed record NameValueRow(string Name, long Area);

    /// <summary>设备状态统计行(双环图:传感/控制设备的在线与离线数)。</summary>
    public sealed record DeviceStatusRow(int SensorOnline, int SensorOffline, int ControllerOnline, int ControllerOffline);

    /// <summary>逐月告警数。</summary>
    public sealed record MonthCountRow(string Month, int Count);

    /// <summary>传感器台账元数据(聚合前的骨架)。</summary>
    private sealed record SensorMeta(int Id, string Name, string? ClassName, string? Unit);

    /// <summary>窗口聚合中间行。</summary>
    private sealed record WindowStat(int SensorId, double Max, double Min, double Avg);


    /// <summary>设备远程控制清单(按基地产业过滤:控制器沿通讯节点的基地归属,与地图打点口径一致;一园多产业包含匹配)。另按基地数据范围过滤。</summary>
    private static async Task<IResult> ControlDevicesAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct, string? industry = null)
    {
        IQueryable<ControlDevice> query = db.ControlDevices.AsNoTracking()
            .Where(c => c.State)
            .Where(c => industry == null
                || (c.CommDevice != null && c.CommDevice.Base != null && c.CommDevice.Base.Industry != null && c.CommDevice.Base.Industry.Contains(industry)));
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<ControlDevice>(c => (int?)c.CommDevice!.BaseId) is { } inScope)
        {
            query = query.Where(inScope);
        }

        // 安全审查 P1(2026-09-12):清单行数硬上限(与地图打点同口径的 runaway 防线)
        var items = await query
            .OrderBy(c => c.SortOrder).ThenBy(c => c.Id)
            .Take(5_000)
            .Select(c => new ControlDeviceRow(
                c.Id,
                c.Name,
                c.Model != null ? c.Model.Name : null,
                c.Plot != null ? c.Plot.Name : null,
                c.OnOff))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<ControlDeviceRow>>.Ok(items));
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
                        UnitText(s.Unit),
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

    /// <summary>
    /// 农田地块图的存放目录(内容根下,不进 wwwroot——发布/前端产物轮换不会覆盖运维替换的图片)。
    /// 管理员按产业放文件即生效:{产业}.webp/.png/.jpg(底图)、{产业}.geojson(田块边界),零代码更换。
    /// </summary>
    private static string FarmlandDir(IWebHostEnvironment env) => Path.Combine(env.ContentRootPath, "farmland-images");

    private static IWebHostEnvironment? appEnvironment;

    /// <summary>注入内容根路径(宿主构建时调用一次)。</summary>
    public static void Initialize(IWebHostEnvironment env) => appEnvironment = env;

    /// <summary>读取设置键值(缺省 null)。</summary>
    private static async Task<string?> GetSettingAsync(XsBigDataDbContext db, string key, CancellationToken ct) =>
        await db.SystemSettings.AsNoTracking().Where(s => s.Key == key).Select(s => s.Value).FirstOrDefaultAsync(ct);

    /// <summary>贴图标定的产业白名单(键 farmland.{产业}.bounds,防任意 settings 键注入)。</summary>
    private static readonly string[] FarmlandIndustryNames = ["粮油", "蔬菜", "茶果", "花卉", "水产", "种业", "中药"];

    /// <summary>判断产业是否可用于农田配置键与文件路径。</summary>
    internal static bool IsFarmlandIndustry(string? industry) =>
        industry is not null && FarmlandIndustryNames.Contains(industry);

    /// <summary>贴图标定保存请求:产业 + [swLng, swLat, neLng, neLat]。</summary>
    public sealed record FarmlandBoundsSaveRequest(string Industry, double[] Bounds);

    /// <summary>
    /// 保存贴图投影范围(可视化标定页):写 settings 键 farmland.{产业}.bounds,详情页每次读库即时生效。
    /// 校验:产业白名单;四元组数值有效且西南角 &lt; 东北角;经纬度落在合法区间。
    /// </summary>
    private static async Task<IResult> SaveFarmlandConfigAsync(
        FarmlandBoundsSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var industry = req.Industry?.Trim() ?? string.Empty;
        if (!IsFarmlandIndustry(industry))
        {
            return Results.Json(ApiResponse<object>.Fail("未知产业"), statusCode: 400);
        }

        if (req.Bounds is not { Length: 4 } b
            || !b.All(double.IsFinite)
            || b[0] >= b[2] || b[1] >= b[3]
            || Math.Abs(b[0]) > 180 || Math.Abs(b[2]) > 180
            || Math.Abs(b[1]) > 90 || Math.Abs(b[3]) > 90)
        {
            return Results.Json(ApiResponse<object>.Fail(
                "bounds 须为 [swLng, swLat, neLng, neLat],数值有效且西南角小于东北角"), statusCode: 400);
        }

        var boundsJson = System.Text.Json.JsonSerializer.Serialize(b);
        await SettingEndpoints.StageSettingsAsync(
            db, http, [($"farmland.{industry}.bounds", boundsJson)], ct);
        audit.Enqueue(
            http.User.CurrentUserId,
            http.User.CurrentUserName,
            "贴图标定",
            $"更新 {industry} 产业底图投影范围:{boundsJson}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResponse<object>.Ok(new { industry, bounds = b }));
    }

    /// <summary>
    /// 农田地块配置(全部可配,不写死):
    /// image = settings 键 farmland.{产业}.image(绝对 URL,优先);否则约定文件端点;都没有则 null(前端回退行政地图)。
    /// bounds = settings 键 farmland.{产业}.bounds,JSON 数组 [swLng,swLat,neLng,neLat](农田图覆盖的地理范围,贴图投影依据)。
    /// blocks = settings 键 farmland.{产业}.blocks(URL);否则约定 GeoJSON 文件端点;都没有则 null(不画田块边界)。
    /// </summary>
    /// <summary>
    /// farmland.* 配置键的 URL 形状闸(2026-09-28 B18):仅放行 / 开头站内相对路径与 http(s)
    /// 绝对地址,其余(含 javascript:/data: 伪协议与含反斜杠的变形)一律视作未配置,回落内置缺省图。
    /// </summary>
    private static string? SafeConfigUrl(string? url) =>
        url is not null && (
            url.StartsWith('/') && !url.StartsWith("//") && !url.Contains('\\')
            || System.Text.RegularExpressions.Regex.IsMatch(url, @"^https?://", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            ? url
            : null;

    private static async Task<IResult> FarmlandConfigAsync(
        XsBigDataDbContext db, CancellationToken ct, string? industry = null)
    {
        if (industry is not null && !IsFarmlandIndustry(industry))
        {
            return Results.Json(ApiResponse<object>.Fail("未知产业"), statusCode: 400);
        }

        var keySuffix = industry ?? "default";
        var image = await GetSettingAsync(db, $"farmland.{keySuffix}.image", ct);
        if (image is null && appEnvironment is not null && FindFarmlandFile(appEnvironment, keySuffix) is not null)
        {
            image = $"/api/industry-screen/farmland-image/{Uri.EscapeDataString(keySuffix)}";
        }

        string? blocksUrl = await GetSettingAsync(db, $"farmland.{keySuffix}.blocks", ct);
        // 2026-09-28(B18):两个配置键读取侧做 URL 形状校验——现状应用内无写入端点、仅直写库可污染,
        // 且 <img src>/<fetch> 对 javascript: 亦不执行,属卫生性防御:拦截伪协议/异常形态,
        // 防未来补"可配置底图"功能时把任意串当 URL 下发。仅放行站内相对路径与 http(s) 绝对地址
        image = SafeConfigUrl(image);
        blocksUrl = SafeConfigUrl(blocksUrl);
        if (blocksUrl is null && appEnvironment is not null)
        {
            var blocksFile = Path.Combine(FarmlandDir(appEnvironment), $"{keySuffix}.geojson");
            if (File.Exists(blocksFile))
            {
                blocksUrl = $"/api/industry-screen/farmland-blocks/{Uri.EscapeDataString(keySuffix)}";
            }
        }

        double[]? bounds = null;
        var boundsRaw = await GetSettingAsync(db, $"farmland.{keySuffix}.bounds", ct);
        if (boundsRaw is not null)
        {
            try
            {
                bounds = System.Text.Json.JsonSerializer.Deserialize<double[]>(boundsRaw);
                if (bounds is not { Length: 4 })
                {
                    bounds = null;
                }
            }
            catch (System.Text.Json.JsonException)
            {
                bounds = null; // 配置写错不炸接口,按未配置处理
            }
        }

        return Results.Ok(ApiResponse<object>.Ok(new { image, bounds, blocks = blocksUrl }));
    }

    /// <summary>按产业输出农田底图文件(支持 webp/png/jpg;不存在回 404,前端回退行政地图)。</summary>
    private static IResult FarmlandImageAsync(string industry)
    {
        if (!IsFarmlandIndustry(industry))
        {
            return Results.NotFound();
        }

        var file = appEnvironment is null ? null : FindFarmlandFile(appEnvironment, industry);
        return file is null ? Results.NotFound() : Results.File(file);
    }

    /// <summary>按产业输出田块边界 GeoJSON 文件(不存在回 404)。</summary>
    private static IResult FarmlandBlocksAsync(string industry)
    {
        if (!IsFarmlandIndustry(industry) || appEnvironment is null)
        {
            return Results.NotFound();
        }

        var file = Path.Combine(FarmlandDir(appEnvironment), $"{industry}.geojson");
        return File.Exists(file)
            ? Results.File(file, "application/geo+json")
            : Results.NotFound();
    }

    /// <summary>探测产业底图文件(优先 webp)。</summary>
    private static string? FindFarmlandFile(IWebHostEnvironment env, string industry)
    {
        return new[] { "avif", "webp", "png", "jpg", "jpeg" }
            .Select(ext => Path.Combine(FarmlandDir(env), $"{industry}.{ext}"))
            .FirstOrDefault(File.Exists);
    }

    /// <summary>环境/水土表格行(实时值与窗口统计;无读数时数值为 null,前端显示 —)。</summary>
    public sealed record SensorStatRow(
        string Name, string? ClassName, string? Unit,
        double? Latest, double? Max, double? Min, double? Avg);

    /// <summary>设备远程控制只读行。</summary>
    public sealed record ControlDeviceRow(int Id, string Name, string? ModelName, string? PlotName, bool OnOff);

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

    /// <summary>最新读数物化载体(SqlQuery 列名按 snake_case 约定对齐属性)。</summary>
    // 审查 N-26:LatestReadingEx 改用共享投影 Infrastructure.LatestReading
}
