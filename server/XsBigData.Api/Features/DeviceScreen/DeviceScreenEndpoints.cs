using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Features.Statistics;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.DeviceScreen;

/// <summary>
/// 设备大屏换源接口:数据全部来自新台账与 sensor_readings 分区表。
/// 组级要求 screen:view 权限(审查 W-2:原仅要求登录,现以权限码区分大屏账号);
/// readings/monthly-statistics 强制时间范围并限制跨度,保证分区裁剪,不返回无界结果。
/// </summary>
public static class DeviceScreenEndpoints
{
    /// <summary>历史曲线单次最大返回点数(超出按等距抽样)。</summary>
    private const int MaxPoints = 10_000;

    /// <summary>时间跨度上限(天,分区裁剪前提,与传感器流水端点一致)。</summary>
    private const int MaxQueryDays = QueryLimits.MaxQueryDays; /* 口径统一(A-P2-8) */

    /// <summary>实时表/最新读数的回看窗口(小时)。</summary>
    private const int RecentWindowHours = 24;

    /// <summary>设备清单行数硬上限(万级传感器下每次轮询的全量物化与 JSON 体积失控防线)。</summary>
    private const int MaxDevices = 5_000;

    public static IEndpointRouteBuilder MapDeviceScreenEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/device-screen").WithTags("设备大屏")
            .RequireAuthorization(AppPermissions.ScreenView);

        // 首屏聚合:设备总数/在线/离线/告警/禁用、类别分布、最近数据时间、无坐标设备数
        group.MapGet("/overview", async (XsBigDataDbContext db, IMemoryCache cache, IServiceScopeFactory scopeFactory, DataScopeContext scopeCtx, CancellationToken ct) =>
        {
            // 审查 XS-PERF-06:计数与类别分布下推 SQL 聚合(GroupBy/Count 全程翻译为 SQL),
            // 不再把全部设备实体物化到内存后 LINQ to Objects 聚合(同 IndustryScreenEndpoints 口径)
            var devicesQuery = QueryScreenDevices(db, await SensorScopePredicateAsync(scopeCtx, ct));
            // 审查修复 2026-12-10(P2-3 数据新鲜度与基地范围不一致):
            //  - 原实现取全库最近 7 天 max(recorded_at) 且用全局缓存键——别的基地有新读数会掩盖
            //    本基地的延迟,不同范围的用户还会共键命中同一缓存值;
            //  - 现改为按可见传感器范围取水位,缓存键含数据范围摘要(同 IndustryScreen 口径),
            //    并显式区分"有读数/从未有读数"两种状态(原 latestTime=null 时延迟提示一并消失,
            //    首次部署与管道全断在界面上无法区分)。
            // 审查 XS-PERF-08:recorded_at 无前导索引,MaxAsync 对 7 天窗口做分区级回溯;
            // 该表写入量大不加全量索引(写放大),此处取 5 分钟缓存的近似值(大屏对 6 小时滞后提示不敏感)
            // 审查修复 2026-10-07 P-6:回源改走 CacheEntryLoader 单飞(XS-PERF-04 口径),工厂自建
            // scope 解析 DbContext,解除对请求作用域 db 的闭包捕获;TTL 维持 5 分钟
            var freshness = await CacheEntryLoader.GetOrCreateAsync(
                cache, $"device-screen:freshness:{await SensorScopeDigestAsync(scopeCtx, ct)}",
                TimeSpan.FromMinutes(5), async (sf, token) =>
                {
                    using var scope = sf.CreateScope();
                    var scopeDb = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
                    var scopeData = scope.ServiceProvider.GetRequiredService<DataScopeContext>();
                    return await FreshnessAsync(scopeDb, await SensorScopePredicateAsync(scopeData, token), token);
                }, scopeFactory);

            // 空库/空范围时 GROUP BY 返回零行,SingleAsync 会抛"Sequence contains no elements";
            // 首屏聚合必须对空数据集给出全零,而非 500(新装环境、清库后首屏均会命中)
            var agg = await devicesQuery
                .GroupBy(_ => 1)
                .Select(g => new
                {
                    Total = g.Count(),
                    Online = g.Count(d => d.OnlineState == DeviceOnlineState.Online),
                    Offline = g.Count(d => d.OnlineState == DeviceOnlineState.Offline),
                    Alarm = g.Count(d => d.OnlineState == DeviceOnlineState.Alarm),
                    Disabled = g.Count(d => !d.Enabled),
                    NoCoordinate = g.Count(d => d.Enabled && d.Lng == null),
                })
                .SingleOrDefaultAsync(ct)
                ?? new
                {
                    Total = 0,
                    Online = 0,
                    Offline = 0,
                    Alarm = 0,
                    Disabled = 0,
                    NoCoordinate = 0,
                };

            // 投影先用匿名类型(EF 可翻译),再于内存映射为具名 record——直接投影 record
            // 构造器在当前 EF 版本不可翻译(GroupBy 失败会整端点 500)
            var byClass = (await devicesQuery
                    .GroupBy(d => d.ClassName)
                    .Select(g => new { Name = g.Key, Count = g.Count() })
                    .OrderByDescending(x => x.Count)
                    .ToListAsync(ct))
                .Select(x => new DeviceScreenClassCount(x.Name, x.Count))
                .ToList();

            return Results.Ok(ApiResponse<DeviceScreenOverview>.Ok(new DeviceScreenOverview(
                agg.Total,
                agg.Online,
                agg.Offline,
                agg.Alarm,
                agg.Disabled,
                agg.NoCoordinate,
                freshness.LatestDataTime,
                freshness.SyncHint,
                freshness.Status,
                byClass)));
        })
            .ProducesEnvelope<DeviceScreenOverview>()
            .WithDataScopeEnforced();

        // 设备清单:地图打点 + 实时表数据源(最新读数取自回看窗口,无读数为 null)
        group.MapGet("/devices", async (XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct) =>
        {
            var since = Infrastructure.BeijingClock.Now.AddHours(-RecentWindowHours);
            // 清单行数硬上限(与 IndustryScreen 清单/地图打点同口径的 runaway 防线);按 Id 稳定序
            var devices = await QueryScreenDevices(db, await SensorScopePredicateAsync(scopeCtx, ct))
                .OrderBy(d => d.Id)
                .Take(MaxDevices)
                .ToListAsync(ct);
            // 审查修复 2026-10-07 P-5:DISTINCT ON 按清单 sensorIds 收窄(数组参数走 ANY),
            // 不再回看窗口全分区扫一遍后在内存丢弃清单外行(与 IndustryScreen MapNodesAsync 同款)
            var latestMap = await LatestReadingsAsync(db, devices.Select(d => d.Id).ToList(), since, ct);
            var items = devices.Select(d =>
            {
                latestMap.TryGetValue(d.Id, out var reading);
                return new DeviceScreenDeviceRow(
                    d.Id,
                    d.Code,
                    d.Name,
                    d.ClassName,
                    d.Unit,
                    (int)d.OnlineState,
                    d.Enabled,
                    d.PlotName,
                    d.BaseName,
                    d.Lng,
                    d.Lat,
                    reading.Value,
                    reading.RecordedAt);
            }).ToList();
            return Results.Ok(ApiResponse<IReadOnlyList<DeviceScreenDeviceRow>>.Ok(items));
        })
            .ProducesEnvelope<IReadOnlyList<DeviceScreenDeviceRow>>()
            .WithDataScopeEnforced();

        // 历史曲线:强制设备 + 时间范围,超出上限等距抽样
        group.MapGet("/readings", async (int sensorId, DateTime? from, DateTime? to, XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct) =>
        {
            // 按基地数据范围:范围外传感器与不存在同形拒绝
            IQueryable<Sensor> sensorQuery = db.Sensors.AsNoTracking().Where(s => s.Id == sensorId);
            if (await SensorScopePredicateAsync(scopeCtx, ct) is { } readingsScope)
            {
                sensorQuery = sensorQuery.Where(readingsScope);
            }

            if (!await sensorQuery.AnyAsync(ct))
            {
                return Results.Ok(ApiResponse<object>.Fail("设备不存在"));
            }

            var end = to ?? Infrastructure.BeijingClock.Now;
            var start = from ?? end.AddHours(-RecentWindowHours);
            if (end <= start)
            {
                return Results.Ok(ApiResponse<object>.Fail("时间范围无效:to 必须晚于 from"));
            }

            if (end - start > TimeSpan.FromDays(MaxQueryDays))
            {
                return Results.Ok(ApiResponse<object>.Fail($"时间跨度不能超过 {MaxQueryDays} 天"));
            }

            var query = db.SensorReadings.AsNoTracking()
                .Where(r => r.SensorId == sensorId && r.RecordedAt >= start && r.RecordedAt < end)
                .OrderBy(r => r.RecordedAt);
            var total = await query.CountAsync(ct);
            var (_, sampled, points) = await LoadPointsAsync(db, sensorId, start, end, total, query, ct);

            return Results.Ok(ApiResponse<DeviceScreenReadings>.Ok(
                new DeviceScreenReadings(total, sampled, ToReadingPoints(points))));
        })
            .ProducesEnvelope<DeviceScreenReadings>()
            .WithDataScopeEnforced();

        // 月统计:按设备聚合 平均/最大/最小/采样数(分区单月扫描)
        group.MapGet("/monthly-statistics", async (int? year, int? month, int? sensorId, XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct) =>
        {
            var y = year ?? Infrastructure.BeijingClock.Now.Year;
            if (y is < 2000 or > 2100)
            {
                return Results.Ok(ApiResponse<object>.Fail("年份无效"));
            }

            var m = month ?? Infrastructure.BeijingClock.Now.Month;
            if (m is < 1 or > 12)
            {
                return Results.Ok(ApiResponse<object>.Fail("月份无效"));
            }

            var start = new DateTime(y, m, 1);
            var end = start.AddMonths(1);
            var query = db.SensorReadings.AsNoTracking()
                .Where(r => r.RecordedAt >= start && r.RecordedAt < end);
            if (sensorId.HasValue)
            {
                query = query.Where(r => r.SensorId == sensorId.Value);
            }

            // 按基地数据范围:聚合范围收窄到范围内传感器(空范围 = 空结果,不是全量)
            var scopePredicate = await SensorScopePredicateAsync(scopeCtx, ct);
            if (scopePredicate is { } monthlyScope)
            {
                var scopedIds = await db.Sensors.AsNoTracking()
                    .Where(monthlyScope)
                    .Select(s => s.Id)
                    .ToListAsync(ct);
                query = query.Where(r => scopedIds.Contains(r.SensorId));
            }

            var items = await query
                .GroupBy(r => r.SensorId)
                .Select(g => new DeviceScreenMonthlyStatRow(
                    g.Key,
                    null,
                    null,
                    null,
                    g.Average(x => x.Value),
                    g.Max(x => x.Value),
                    g.Min(x => x.Value),
                    g.Count()))
                .ToListAsync(ct);

            // 附设备名与单位,前端免二次关联
            var ids = items.Select(i => i.SensorId).ToList();
            var names = await db.Sensors.AsNoTracking()
                .Where(s => ids.Contains(s.Id))
                .Select(s => new { s.Id, s.Name, s.Code, Unit = s.Model!.DataUnit })
                .ToDictionaryAsync(s => s.Id, ct);

            var result = items.Select(i => new DeviceScreenMonthlyStatRow(
                i.SensorId,
                names.GetValueOrDefault(i.SensorId)?.Name,
                names.GetValueOrDefault(i.SensorId)?.Code,
                names.GetValueOrDefault(i.SensorId)?.Unit,
                i.Avg,
                i.Max,
                i.Min,
                i.Samples)).ToList();

            return Results.Ok(ApiResponse<IReadOnlyList<DeviceScreenMonthlyStatRow>>.Ok(result));
        })
            .ProducesEnvelope<IReadOnlyList<DeviceScreenMonthlyStatRow>>()
            .WithDataScopeEnforced();

        // 设备详情:台账 + 阈值 + 最近 24 小时读数(与历史曲线同一套 SQL 抽样,审查 M-5:
        // 秒级设备一天可达 8.64 万点,此前无界物化全部点,数据库/对象分配/序列化/网络成本失控)
        group.MapGet("/device/{id}", async (int id, XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct) =>
        {
            var since = Infrastructure.BeijingClock.Now.AddHours(-RecentWindowHours);
            var device = await QueryScreenDevices(db, await SensorScopePredicateAsync(scopeCtx, ct))
                .FirstOrDefaultAsync(d => d.Id == id, ct);
            if (device is null)
            {
                return Results.Ok(ApiResponse<object>.Fail("设备不存在"));
            }

            var (total, sampled, points) = await LoadPointsAsync(db, id, since, Infrastructure.BeijingClock.Now, ct: ct);

            return Results.Ok(ApiResponse<DeviceScreenDeviceDetail>.Ok(new DeviceScreenDeviceDetail(
                device.Id,
                device.Code,
                device.Name,
                device.ClassName,
                device.Unit,
                device.UpLimit,
                device.DownLimit,
                (int)device.OnlineState,
                device.Enabled,
                device.PlotName,
                device.BaseName,
                device.Lng,
                device.Lat,
                total,
                sampled,
                ToReadingPoints(points))));
        })
            .ProducesEnvelope<DeviceScreenDeviceDetail>()
            .WithDataScopeEnforced();

        return app;
    }

    /// <summary>
    /// 读取 [start, end) 读数点(审查 M-5 自 /readings 抽取共用):≤ MaxPoints 全量物化,
    /// 超出按行号取模等距抽样下推 SQL(审查 2026-09-08 A-5),不再全量物化后内存取样;
    /// 保留首行 + 每 stride 行一个样本(原"恰好整除时丢末行"的内存取样口径由首行+步长近似替代)。
    /// 传入 precomputedTotal 可复用调用方已执行的 count(本库同上下文禁止并行查询)。
    /// </summary>
    private static async Task<(int Total, bool Sampled, List<(DateTime Time, double Value)> Points)> LoadPointsAsync(
        XsBigDataDbContext db, int sensorId, DateTime start, DateTime end,
        int? precomputedTotal = null, IQueryable<SensorReading>? query = null, CancellationToken ct = default)
    {
        query ??= db.SensorReadings.AsNoTracking()
            .Where(r => r.SensorId == sensorId && r.RecordedAt >= start && r.RecordedAt < end)
            .OrderBy(r => r.RecordedAt);
        var total = precomputedTotal ?? await query.CountAsync(ct);

        List<(DateTime Time, double Value)> points;
        if (total <= MaxPoints)
        {
            points = await query
                .Select(r => new ValueTuple<DateTime, double>(r.RecordedAt, r.Value))
                .ToListAsync(ct);
        }
        else
        {
            var stride = (int)Math.Ceiling((double)total / MaxPoints);
            var startText = start.ToString("yyyy-MM-dd HH:mm:ss");
            var endText = end.ToString("yyyy-MM-dd HH:mm:ss");
            points = (await db.Database
                .SqlQuery<SqlPointRow>($"""
                    SELECT recorded_at AS item1, value AS item2
                    FROM (
                        SELECT recorded_at, value, row_number() OVER (ORDER BY recorded_at) AS rn
                        FROM sensor_readings
                        WHERE sensor_id = {sensorId}
                          AND recorded_at >= {startText}::timestamp
                          AND recorded_at < {endText}::timestamp
                    ) s
                    WHERE s.rn % {stride} = 1
                    ORDER BY recorded_at
                    """)
                .ToListAsync(ct))
                .Select(p => (p.Item1, p.Item2))
                .ToList();
        }

        return (total, total > MaxPoints, points);
    }

    /// <summary>元组只是内部查询载体:对外必须映射为具名记录(ValueTuple 在默认 STJ 下
    /// 会被序列化成空对象,与声明的契约形状不符——2026-11 评审)。</summary>
    private static List<ReadingPoint> ToReadingPoints(List<(DateTime Time, double Value)> points) =>
        points.Select(p => new ReadingPoint(p.Time, p.Value)).ToList();

    /// <summary>
    /// 大屏设备投影:台账 + 型号/类别 + 地块(坐标)/基地。
    /// 坐标在地块层(Sensor 无经纬度),无地块或地块无坐标的设备 Lng/Lat 为 null,由前端进"无坐标"清单。
    /// scopePredicate:按基地数据范围的传感器谓词(通讯节点 → 基地链;null = 不过滤),五个端点共用同一收口。
    /// </summary>
    private static IQueryable<ScreenDeviceRow> QueryScreenDevices(
        XsBigDataDbContext db, Expression<Func<Sensor, bool>>? scopePredicate)
    {
        var sensors = db.Sensors.AsNoTracking();
        if (scopePredicate is { } scope)
        {
            sensors = sensors.Where(scope);
        }

        // 审查 N-16(2026-09-09):Sensor.Model/Model.Class/Plot/Plot.Base 导航属性已全部配置,
        // 4 层手写 LEFT JOIN + 一串 `!` 改为导航属性投影——25 行降到 15 行,EF 生成同样的 LEFT JOIN
        return sensors.Select(s => new ScreenDeviceRow
        {
            Id = s.Id,
            Code = s.Code,
            Name = s.Name,
            ClassName = s.Model!.Class!.Name ?? s.Model!.Name,
            Unit = s.Model!.DataUnit,
            UpLimit = s.UpLimit,
            DownLimit = s.DownLimit,
            OnlineState = s.OnlineState,
            Enabled = s.State,
            PlotName = s.Plot!.Name,
            BaseName = s.Plot!.Base!.Name,
            Lng = s.Plot!.CenterLng,
            Lat = s.Plot!.CenterLat,
        });
    }

    /// <summary>数据范围传感器谓词(通讯节点 → 基地链;null = 全域且未选基地,不过滤)。</summary>
    private static async Task<Expression<Func<Sensor, bool>>?> SensorScopePredicateAsync(
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        var dataScope = await scopeCtx.GetAsync(ct);
        return dataScope.ToPredicate<Sensor>(s => (int?)s.CommDevice!.BaseId);
    }

    /// <summary>
    /// 数据范围摘要(缓存键要素,口径同 IndustryScreenEndpoints.SensorScopeDigestAsync)。
    /// <see cref="DataScope.ToPredicate{T}"/> 的过滤结果由 (全域, 当前基地, 关联基地集) 三要素唯一决定,
    /// 三要素序列化进键:同摘要必同结果可共享,不同范围绝不共键——新鲜度水位随范围变化,
    /// 键不含范围会让非全域用户命中全域缓存,把别的基地的读数当成自己的。
    /// </summary>
    private static async Task<string> SensorScopeDigestAsync(DataScopeContext scopeCtx, CancellationToken ct)
    {
        var scope = await scopeCtx.GetAsync(ct);
        var ids = string.Join(',', scope.AllowedBaseIds.OrderBy(x => x));
        return $"{(scope.ScopeAll ? "all" : "sub")}:base={scope.CurrentBaseId?.ToString() ?? "*"}:ids={ids}";
    }

    /// <summary>新鲜度回看窗口(天):与既有口径一致,窗口内无读数即判为"无近期数据"。</summary>
    private const int FreshnessWindowDays = 7;

    /// <summary>滞后提示阈值(小时):超过即提示检查同步管道。</summary>
    private const int FreshnessStaleHours = 6;

    /// <summary>
    /// 按可见范围取数据新鲜度(审查修复 2026-12-10 P2-3)。
    /// 逐级放宽时间下界,避免为"从未有读数"这一种状态对全表做无界扫描:
    /// ① 窗口内 max(走分区裁剪,常规路径);② 窗口外是否还有读数(仅在①为空时探一次,
    /// 用 EXISTS 短路,命中即停)——用于区分"从未有读数"与"有读数但已超出窗口"。
    /// </summary>
    private static async Task<FreshnessResult> FreshnessAsync(
        XsBigDataDbContext db, Expression<Func<Sensor, bool>>? scopePredicate, CancellationToken ct)
    {
        var now = Infrastructure.BeijingClock.Now;
        var sensorIds = await db.Sensors.AsNoTracking()
            .Where(scopePredicate ?? (_ => true))
            .Select(s => s.Id)
            .ToListAsync(ct);
        if (sensorIds.Count == 0)
        {
            // 范围内没有传感器:与"有传感器但从未上报"语义不同,前端按无设备处理
            return new FreshnessResult(null, null, DeviceScreenFreshnessStatus.NoDevice);
        }

        var latest = await db.SensorReadings.AsNoTracking()
            .Where(r => sensorIds.Contains(r.SensorId) && r.RecordedAt >= now.AddDays(-FreshnessWindowDays))
            .MaxAsync(r => (DateTime?)r.RecordedAt, ct);
        if (latest is { } t)
        {
            return now - t > TimeSpan.FromHours(FreshnessStaleHours)
                ? new FreshnessResult(t, "数据超过 6 小时未更新,请检查同步管道", DeviceScreenFreshnessStatus.Stale)
                : new FreshnessResult(t, null, DeviceScreenFreshnessStatus.Fresh);
        }

        // 窗口内无读数:探一次窗口外是否存在读数(EXISTS 命中即停,不物化)
        var everHadReading = await db.SensorReadings.AsNoTracking()
            .Where(r => sensorIds.Contains(r.SensorId))
            .AnyAsync(ct);
        return everHadReading
            ? new FreshnessResult(null, "数据超过 7 天未更新,请检查同步管道", DeviceScreenFreshnessStatus.NoRecentData)
            : new FreshnessResult(null, "范围内设备尚未上报过数据", DeviceScreenFreshnessStatus.NeverReported);
    }

    /// <summary>新鲜度回源结果(缓存值;LatestDataTime 为窗口内最新读数时刻)。</summary>
    private sealed record FreshnessResult(DateTime? LatestDataTime, string? SyncHint, DeviceScreenFreshnessStatus Status);

    /// <summary>
    /// 数据新鲜度状态(审查修复 2026-12-10 P2-3):把原先"null 即无提示"的二值语义显式化,
    /// 让前端能区分"从未上报""超出回看窗口""滞后""正常"四种情形。
    /// </summary>
    public enum DeviceScreenFreshnessStatus
    {
        /// <summary>窗口内有读数且未超滞后阈值。</summary>
        Fresh = 0,

        /// <summary>窗口内有读数但已超过滞后阈值。</summary>
        Stale = 1,

        /// <summary>回看窗口内无读数,但历史上曾有读数(管道中断超过窗口)。</summary>
        NoRecentData = 2,

        /// <summary>范围内设备从未上报过读数(新装/未接入)。</summary>
        NeverReported = 3,

        /// <summary>数据范围内没有任何传感器。</summary>
        NoDevice = 4,
    }

    /// <summary>
    /// 回看窗口内每个传感器的最新一条读数(原生 DISTINCT ON,库内直接每传感器一行;
    /// 审查修复 2026-10-07 P-5:按 sensorIds 走 ANY 数组参数收窄,空清单直接短路免一次往返)。
    /// </summary>
    private static async Task<Dictionary<int, (double Value, DateTime RecordedAt)>> LatestReadingsAsync(
        XsBigDataDbContext db, IReadOnlyList<int> sensorIds, DateTime since, CancellationToken ct)
    {
        if (sensorIds.Count == 0)
        {
            return new();
        }

        // 坑:原生 SQL 的 DateTime 参数 Npgsql 一律按 timestamptz 推断(只收 UTC),
        // 与库内 timestamp(北京时间本地语义)不匹配;以文本参数 + ::timestamp 显式转换绕开 Kind 校验
        var sinceText = since.ToString("yyyy-MM-dd HH:mm:ss");
        var rows = await db.Database.SqlQuery<LatestReading>($"""
            SELECT DISTINCT ON (r.sensor_id)
                   r.sensor_id,
                   r.value,
                   r.recorded_at
            FROM sensor_readings r
            WHERE r.sensor_id = ANY({sensorIds})
                AND r.recorded_at >= {sinceText}::timestamp
            ORDER BY r.sensor_id, r.recorded_at DESC
            """).ToListAsync(ct);
        return rows.ToDictionary(r => r.SensorId, r => (r.Value, r.RecordedAt));
    }


    /// <summary>大屏首屏聚合(GET /api/device-screen/overview)。</summary>
    public sealed record DeviceScreenOverview(
        int Total, int Online, int Offline, int Alarm, int Disabled, int NoCoordinate,
        DateTime? LatestDataTime, string? SyncHint, DeviceScreenFreshnessStatus FreshnessStatus,
        IReadOnlyList<DeviceScreenClassCount> ByClass);

    /// <summary>设备类别分布行(overview.byClass)。</summary>
    public sealed record DeviceScreenClassCount(string? Name, int Count);

    /// <summary>大屏设备清单行(GET /api/device-screen/devices)。</summary>
    public sealed record DeviceScreenDeviceRow(
        int Id, string Code, string Name, string? ClassName, string? Unit, int OnlineState, bool Enabled,
        string? PlotName, string? BaseName, double? Lng, double? Lat,
        double LatestValue, DateTime LatestTime);

    /// <summary>历史曲线数据点(时间 + 值,具名形状供生成契约/守卫核验)。</summary>
    public sealed record ReadingPoint(DateTime Time, double Value);

    /// <summary>历史曲线(GET /api/device-screen/readings)。</summary>
    public sealed record DeviceScreenReadings(
        int Total, bool Sampled, IReadOnlyList<ReadingPoint> Points);

    /// <summary>月统计行(GET /api/device-screen/monthly-statistics)。</summary>
    public sealed record DeviceScreenMonthlyStatRow(
        int SensorId, string? Name, string? Code, string? Unit,
        double Avg, double Max, double Min, int Samples);

    /// <summary>设备详情(GET /api/device-screen/device/{id})。</summary>
    public sealed record DeviceScreenDeviceDetail(
        int Id, string Code, string Name, string? ClassName, string? Unit, double? UpLimit, double? DownLimit,
        int OnlineState, bool Enabled, string? PlotName, string? BaseName, double? Lng, double? Lat,
        int Total, bool Sampled, IReadOnlyList<ReadingPoint> Points);

    /// <summary>大屏设备行(端点内共享投影)。</summary>
    private sealed class ScreenDeviceRow
    {
        public int Id { get; init; }
        public string Code { get; init; } = "";
        public string Name { get; init; } = "";
        public string? ClassName { get; init; }
        public string? Unit { get; init; }
        public double? UpLimit { get; init; }
        public double? DownLimit { get; init; }
        public DeviceOnlineState OnlineState { get; init; }
        public bool Enabled { get; init; }
        public string? PlotName { get; init; }
        public string? BaseName { get; init; }
        public double? Lng { get; init; }
        public double? Lat { get; init; }
    }

    /// <summary>原生 SQL 采样点投影(列别名 item1/item2,经 snake_case 约定映射)。</summary>
    private sealed record SqlPointRow(DateTime Item1, double Item2);
}
