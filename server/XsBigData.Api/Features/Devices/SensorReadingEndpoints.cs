using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Devices;

/// <summary>
/// 传感器读数流水:批量写入 + 按传感器与时间范围查询(时间条件触发 PG 月分区裁剪)。
/// 写入属数据面接口(采集侧/联调推送),高频路径不走审计;顺带把传感器在线状态
/// 置为在线(运行态由流水驱动,见 document/设备台账字段反推.md 状态机备注)。
/// </summary>
public static class SensorReadingEndpoints
{
    /// <summary>单次查询最长跨度(天):防跨分区大范围扫描。</summary>
    private const int MaxQueryDays = QueryLimits.MaxQueryDays; /* 口径统一(A-P2-8) */

    /// <summary>单页上限与单批写入上限。</summary>
    private const int MaxPageSize = 1000;

    /// <summary>
    /// 单批写入上限与分块提交大小。审查 XS-PERF-09(2026-09-11):原 10000 的单批使
    /// sensorIds.Contains 生成巨型 IN(校验/联动两次)、ChangeTracker 峰值约一万实体;
    /// 收敛到 1000 并按块提交,内存与 SQL 体积有界,采集侧可自行分片重试。
    /// </summary>
    private const int MaxBatchSize = 1000;

    private const int InsertChunkSize = 500;

    public static IEndpointRouteBuilder MapSensorReadingEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/sensor-readings").WithTags("传感器流水");

        group.MapGet("/", ListAsync).RequirePermission(AppPermissions.SensorReadingList)
            .ProducesEnvelope<PagedResult<ReadingRow>>()
            .WithDataScopeEnforced();
        // 安全审查 S4:组合限流(admin-write-heavy = 固定窗口 60 次/分/用户 ∧ 并发 4/用户)——
        // 框架每端点只认一个 EnableRateLimitingAttribute,双维度必须收敛为单一策略(见 AdminRateLimiter)
        group.MapPost("/", AddAsync).RequirePermission(AppPermissions.SensorReadingAdd)
            .RequireRateLimiting(AdminRateLimiter.WriteHeavyPolicyName)
            .ProducesEnvelope<int>()
            .WithDataScopeEnforced();

        return app;
    }

    public sealed record ReadingRow(long Id, int SensorId, double Value, DateTime RecordedAt);

    public sealed record ReadingItem(int SensorId, double Value, DateTime? RecordedAt = null);

    /// <summary>Items 必填(补充报告 C5):否则 {"items":null} 会在空引用处抛 500 而非 400。</summary>
    public sealed record AddReadingsRequest([Required] IReadOnlyList<ReadingItem> Items);

    private static async Task<IResult> ListAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct,
        int sensorId, DateTime? from, DateTime? to, int page = 1, int pageSize = QueryLimits.PageSizeLarge)
    {
        // 按基地数据范围:范围外传感器与不存在同形拒绝(不泄露存在性)
        IQueryable<Sensor> sensorQuery = db.Sensors.AsNoTracking().Where(s => s.Id == sensorId);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<Sensor>(s => (int?)s.CommDevice!.BaseId) is { } sensorScope)
        {
            sensorQuery = sensorQuery.Where(sensorScope);
        }

        if (!await sensorQuery.AnyAsync(ct))
        {
            return Results.NotFound();
        }

        // 时间条件缺省回落最近 24 小时:强制带时间范围是分区裁剪的前提,不带时间 = 扫全部分区
        from ??= Infrastructure.BeijingClock.Now.AddDays(-1);
        to ??= Infrastructure.BeijingClock.Now;
        if (to.Value <= from.Value)
        {
            return Results.Ok(ApiResponse<object>.Fail("时间范围无效:to 必须晚于 from"));
        }

        if ((to.Value - from.Value).TotalDays > MaxQueryDays)
        {
            return Results.Ok(ApiResponse<object>.Fail($"时间范围过大,单次最长 {MaxQueryDays} 天"));
        }

        Paging.Clamp(ref page, ref pageSize, MaxPageSize);

        // 时间口径(A-P2-8):左闭右开 [from, to),与告警事件等查询统一(半开区间,相邻窗口不重不漏)
        var query = db.SensorReadings.AsNoTracking()
            .Where(r => r.SensorId == sensorId && r.RecordedAt >= from.Value && r.RecordedAt < to.Value);

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderBy(r => r.RecordedAt).ThenBy(r => r.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(r => new ReadingRow(r.Id, r.SensorId, r.Value, r.RecordedAt))
            .ToListAsync(ct);

        return Results.Ok(ApiResponse<PagedResult<ReadingRow>>.Ok(new PagedResult<ReadingRow>(items, total)));
    }

    private static async Task<IResult> AddAsync(
        AddReadingsRequest req, XsBigDataDbContext db, DataScopeContext scopeCtx,
        ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (req.Items.Count == 0)
        {
            return Results.Ok(ApiResponse<object>.Fail("提交列表为空"));
        }

        if (req.Items.Count > MaxBatchSize)
        {
            return Results.Ok(ApiResponse<object>.Fail($"单批最多 {MaxBatchSize} 条"));
        }

        // 存在性/启用状态先行校验给友好提示,避免落成 FK 冲突裸 500;禁用设备不收数。
        // 按基地数据范围收窄:范围外传感器并入"不存在或已禁用",不收其数(采集侧越权即静默拒绝)
        var sensorIds = req.Items.Select(i => i.SensorId).Distinct().ToList();
        var validQuery = db.Sensors
            .Where(s => sensorIds.Contains(s.Id) && s.State);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<Sensor>(s => (int?)s.CommDevice!.BaseId) is { } sensorScope)
        {
            validQuery = validQuery.Where(sensorScope);
        }

        var validIds = await validQuery
            .Select(s => s.Id)
            .ToListAsync(ct);
        var missing = sensorIds.Except(validIds).ToList();
        if (missing.Count > 0)
        {
            return Results.Ok(ApiResponse<object>.Fail($"传感器不存在或已禁用:{string.Join("、", missing)}"));
        }

        var now = Infrastructure.BeijingClock.Now;
        // 审查 XS-PERF-09:按块提交,ChangeTracker 峰值有界;跨块无事务包裹——
        // 与原单批语义一致(每块独立原子),中途失败已提交块不回滚,采集侧按唯一键幂等重放
        var items = req.Items.Select(i => new SensorReading
        {
            SensorId = i.SensorId,
            Value = i.Value,
            RecordedAt = i.RecordedAt ?? now,
        }).ToList();
        foreach (var chunk in items.Chunk(InsertChunkSize))
        {
            db.SensorReadings.AddRange(chunk);
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex)
            {
                // 审查 L-6:按 SqlState 区分错误并留痕——此前所有 DbUpdateException 都报"超出分区范围"
                // 且不记日志,FK/约束/唯一冲突全被误导到排障方向
                var logger = loggerFactory.CreateLogger(typeof(SensorReadingEndpoints));
                logger.LogWarning(ex, "传感器读数写入失败(批大小 {Count},传感器 {SensorIds})",
                    chunk.Length, string.Join(',', chunk.Select(r => r.SensorId).Distinct()));

                // 审查 M-1:(sensor_id, recorded_at) 已是数据库唯一约束,重试重放同批数据不再落重复行,显式告知
                if (PgErrors.IsUniqueViolation(ex))
                {
                    return Results.Ok(ApiResponse<object>.Fail("写入失败:同一传感器同一时间已存在读数(疑似重复提交)"));
                }

                // 前置校验已排除 FK 冲突;检查违反在此处最可能是采集时间落在不存在的分区(后台任务未预建)
                if (PgErrors.IsCheckViolation(ex))
                {
                    return Results.Ok(ApiResponse<object>.Fail("写入失败:采集时间可能超出已有分区范围"));
                }

                return Results.Ok(ApiResponse<object>.Fail("写入失败:数据未通过数据库约束校验"));
            }
            finally
            {
                // 审查 XS-PERF-09:已提交/失败的实体立即脱离跟踪器,分块循环下不再累积
                db.ChangeTracker.Clear();
            }
        }

        // 运行态联动:上报即在线(机型公式换算/校正系数由采集侧完成,见反推文档)
        await db.Sensors
            .Where(s => sensorIds.Contains(s.Id))
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.OnlineState, DeviceOnlineState.Online), ct);

        return Results.Ok(ApiResponse<int>.Ok(req.Items.Count, $"已写入 {req.Items.Count} 条"));
    }
}
