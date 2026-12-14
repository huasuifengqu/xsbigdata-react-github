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
            .ProducesEnvelope<DeviceStatusRow>()
            .WithDataScopeEnforced();
        group.MapGet("/alarm-monthly", AlarmMonthlyAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<MonthCountRow>>()
            .WithDataScopeEnforced();
        group.MapGet("/environment", EnvironmentAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<SensorStatRow>>()
            .WithDataScopeEnforced();
        group.MapGet("/soil-monthly", SoilMonthlyAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<SensorStatRow>>()
            .WithDataScopeEnforced();
        group.MapGet("/control-devices", ControlDevicesAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<ControlDeviceRow>>()
            .WithDataScopeEnforced();
        // 通用产业子页"历史数据曲线"与灌溉阀门(查询/下发)已按职责拆分:
        // SensorHistoryEndpoints / ValveControlEndpoints(审查 M-2),在此不重复注册
        // 地图打点/物联节点与农田地块图三端点(审查 A-4/2026-10-07)同样拆分,共用本组前缀挂载:
        // 路由字符串/HTTP 方法/行为/响应契约一字不改,仅代码挪入各自文件
        IndustryScreenMapEndpoints.MapRoutes(group);
        FarmlandEndpoints.MapRoutes(group);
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

    /// <summary>产业归属过滤(一园多产业的基地按包含匹配,如古来承山堂="茶果,中药")。</summary>
    /// <remarks>审查 N-7(2026-09-09):原"产业归属"谓词在本方法内逐字拷贝 4 份,抽扩展方法收敛;
    /// EF 对导航链自动生成 NULL 判定,LIKE 对 NULL 行为天然为假,无需手写三级空判。</remarks>
    private static IQueryable<Sensor> InIndustry(this IQueryable<Sensor> q, string industry) =>
        q.Where(s => s.CommDevice!.Base!.Industry!.Contains(industry));

    // 老数据按控制器所属企业筛选，本地台账沿用节点基地。数据范围仍单独沿通信节点校验。
    internal static IQueryable<ControlDevice> InIndustry(this IQueryable<ControlDevice> q, string industry) =>
        q.Where(c => c.SourceBaseId != null
            ? c.SourceBase!.Industry!.Contains(industry)
            : c.CommDevice!.Base!.Industry!.Contains(industry));

    private static async Task<IResult> DeviceStatusAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct, string? industry = null)
    {
        var dataScope = await scopeCtx.GetAsync(ct);
        var sensorScope = dataScope.ToPredicate<Sensor>(s => (int?)s.CommDevice!.BaseId);
        var controlScope = dataScope.ToPredicate<ControlDevice>(c => (int?)c.CommDevice!.BaseId);

        var sensors = db.Sensors.Where(s => s.State);
        var controls = db.ControlDevices.Where(c => c.State);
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

        // 两类设备均只统计启用记录，按运行态分组。开关位置和台账启用标志都不代表在线。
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
                Online = g.Count(c => c.OnlineState == DeviceOnlineState.Online),
                Offline = g.Count(c => c.OnlineState != DeviceOnlineState.Online),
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
    /// 产业筛选与设备状态和控制清单使用同一归属。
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
            var industryControls = db.ControlDevices.InIndustry(industry);
            query = query.Where(e =>
                (e.TargetType == AlertTargetType.Sensor && db.Sensors.Any(s => s.Id == e.TargetId
                    && s.CommDevice != null && s.CommDevice.Base != null && s.CommDevice.Base.Industry != null && s.CommDevice.Base.Industry.Contains(industry)))
                || (e.TargetType == AlertTargetType.Controller && industryControls.Any(c => c.Id == e.TargetId)));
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

    /// <summary>环境实时数据缓存 TTL(审查修复 2026-10-07 P-1:30-60s 建议区间取下限,贴"实时"口径)。</summary>
    private static readonly TimeSpan EnvironmentCacheTtl = TimeSpan.FromSeconds(30);

    /// <summary>水土月统计缓存 TTL(审查修复 2026-10-07 P-1:自然月窗口口径稳定,与 VarietyOccupation 同档 5 分钟)。</summary>
    private static readonly TimeSpan SoilMonthlyCacheTtl = TimeSpan.FromMinutes(5);

    /// <summary>
    /// 数据范围摘要(审查修复 2026-10-07 P-1 缓存键要素)。<see cref="DataScope.ToPredicate{T}"/> 的过滤
    /// 结果由 (全域, 当前基地, 关联基地集) 三要素唯一决定,三要素序列化进键:同摘要必同结果可共享,
    /// 不同范围绝不共键。与 VarietyOccupationAsync 的"结果不随范围变化可安全共享"不同,
    /// 本聚合结果随范围变化——键不含范围会让非全域用户命中全域缓存造成越权泄露。
    /// 基地集语义上已去重,排序后拼接保证序列化稳定(键形态可读,免哈希碰撞论证)。
    /// </summary>
    private static async Task<string> SensorScopeDigestAsync(DataScopeContext scopeCtx, CancellationToken ct)
    {
        var scope = await scopeCtx.GetAsync(ct);
        var ids = string.Join(',', scope.AllowedBaseIds.OrderBy(x => x));
        return $"{(scope.ScopeAll ? "all" : "sub")}:base={scope.CurrentBaseId?.ToString() ?? "*"}:ids={ids}";
    }

    /// <summary>环境实时数据:全部启用传感器 近 24 小时 最大/最小/均值 + 最新一条(实时值)。按基地数据范围过滤。</summary>
    private static async Task<IResult> EnvironmentAsync(
        IMemoryCache cache, IServiceScopeFactory scopeFactory, DataScopeContext scopeCtx, CancellationToken ct)
    {
        // 审查修复 2026-10-07 P-1:近 24h 窗口聚合(当月分区 GroupBy 扫描)被大屏 10-30s 轮询持续放大,
        // 套 CacheEntryLoader 单飞回源(与 VarietyOccupationAsync 同款);键含数据范围摘要,按范围分桶共享
        var cacheKey = $"industry-screen:environment:{await SensorScopeDigestAsync(scopeCtx, ct)}";
        var rows = await CacheEntryLoader.GetOrCreateAsync(
            cache, cacheKey, EnvironmentCacheTtl, async (scopeFactory, ct) =>
        {
            using var scope = scopeFactory.CreateScope();
            var scopeDb = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            var scopeData = scope.ServiceProvider.GetRequiredService<DataScopeContext>();
            return await SensorStatRowsAsync(scopeDb, scopeData, Infrastructure.BeijingClock.Now.AddHours(-24), ct);
        }, scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyList<SensorStatRow>>.Ok(rows));
    }

    /// <summary>水土数据月统计:全部启用传感器 本自然月 最大/最小/均值 + 最新一条。按基地数据范围过滤。</summary>
    private static async Task<IResult> SoilMonthlyAsync(
        IMemoryCache cache, IServiceScopeFactory scopeFactory, DataScopeContext scopeCtx, CancellationToken ct)
    {
        // 审查修复 2026-10-07 P-1:同 environment 套缓存,月窗口 5 分钟;键含数据范围摘要
        var cacheKey = $"industry-screen:soil-monthly:{await SensorScopeDigestAsync(scopeCtx, ct)}";
        var rows = await CacheEntryLoader.GetOrCreateAsync(
            cache, cacheKey, SoilMonthlyCacheTtl, async (scopeFactory, ct) =>
        {
            var now = Infrastructure.BeijingClock.Now;
            using var scope = scopeFactory.CreateScope();
            var scopeDb = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            var scopeData = scope.ServiceProvider.GetRequiredService<DataScopeContext>();
            return await SensorStatRowsAsync(scopeDb, scopeData, new DateTime(now.Year, now.Month, 1), ct);
        }, scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyList<SensorStatRow>>.Ok(rows));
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


    /// <summary>控制清单与地图、统计共用产业归属，另按通信节点所属基地校验数据范围。</summary>
    private static async Task<IResult> ControlDevicesAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct, string? industry = null)
    {
        var query = db.ControlDevices.AsNoTracking().Where(c => c.State);
        if (!string.IsNullOrWhiteSpace(industry))
        {
            query = query.InIndustry(industry);
        }
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<ControlDevice>(c => (int?)c.CommDevice!.BaseId) is { } inScope)
        {
            query = query.Where(inScope);
        }

        // 安全审查 P1(2026-09-12):清单行数硬上限(与地图打点同口径的 runaway 防线)
        var rows = await query
            .OrderBy(c => c.SortOrder).ThenBy(c => c.Id)
            .Take(5_000)
            .Select(c => new
            {
                Row = new ControlDeviceRow(c.Id, c.Name, c.Model != null ? c.Model.Name : null,
                    c.Plot != null ? c.Plot.Name : null, c.OnOff),
                c.PortNum,
                Node = c.CommDevice != null ? c.CommDevice.Name : null,
            })
            .ToListAsync(ct);
        // 同一棚内有多个同名控制器。只消歧用户可见的显示名称，指令仍使用原设备 ID。
        var names = rows.ToLookup(x => x.Row.Name);
        var ports = rows.ToLookup(x => (x.Row.Name, x.PortNum));
        var items = rows.Select(x =>
        {
            if (names[x.Row.Name].Count() == 1) return x.Row;
            var suffix = x.PortNum.HasValue && ports[(x.Row.Name, x.PortNum)].Count() == 1
                ? $"端口{x.PortNum}" : $"{x.Node} #{x.Row.Id}";
            return x.Row with { Name = $"{x.Row.Name}（{suffix}）" };
        }).ToList();
        return Results.Ok(ApiResponse<IReadOnlyList<ControlDeviceRow>>.Ok(items));
    }

    /// <summary>注入内容根路径(宿主构建时调用一次;实现随 A-4 拆分移入 FarmlandEndpoints,宿主调用点不变)。</summary>
    public static void Initialize(IWebHostEnvironment env) => FarmlandEndpoints.Initialize(env);

    /// <summary>农田产业白名单(审查 A-4:实现移入 FarmlandEndpoints,此处转发保持既有调用点不变)。</summary>
    internal static bool IsFarmlandIndustry(string? industry) => FarmlandEndpoints.IsFarmlandIndustry(industry);

    /// <summary>环境/水土表格行(实时值与窗口统计;无读数时数值为 null,前端显示 —)。</summary>
    public sealed record SensorStatRow(
        string Name, string? ClassName, string? Unit,
        double? Latest, double? Max, double? Min, double? Avg);

    /// <summary>设备远程控制只读行。</summary>
    public sealed record ControlDeviceRow(int Id, string Name, string? ModelName, string? PlotName, bool OnOff);

    /// <summary>最新读数物化载体(SqlQuery 列名按 snake_case 约定对齐属性)。</summary>
    // 审查 N-26:LatestReadingEx 改用共享投影 Infrastructure.LatestReading
}
