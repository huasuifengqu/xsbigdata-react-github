using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.IndustryScreen;

/// <summary>
/// 传感器历史曲线(审查 M-2 自 IndustryScreenEndpoints 拆分;老版通用产业页"历史数据曲线"
/// = getSensorDataTmpByBpId 近 7 天时序)。时间窗默认 7 天;读数过密时均匀抽样至最多 500 点
/// (保首尾),趋势不失真、前端渲染不卡。按基地数据范围过滤(传感器 → 通讯节点 → 基地,越权与不存在同形)。
/// </summary>
public static class SensorHistoryEndpoints
{
    public static IEndpointRouteBuilder MapSensorHistoryEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/industry-screen").WithTags("产业大屏子页");

        // 通用产业子页"历史数据曲线"(老版 getSensorDataTmpByBpId 时序)
        group.MapGet("/sensor-history", SensorHistoryAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<SensorHistoryRow>()
            .WithDataScopeEnforced();

        return app;
    }

    private static async Task<IResult> SensorHistoryAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct, int sensorId, int hours = 168)
    {
        if (hours is < 1 or > 24 * 31)
        {
            hours = 168;
        }

        IQueryable<Sensor> sensorQuery = db.Sensors.AsNoTracking().Where(s => s.Id == sensorId);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<Sensor>(s => (int?)s.CommDevice!.BaseId) is { } inScope)
        {
            sensorQuery = sensorQuery.Where(inScope);
        }

        // 单位取模型/类别两级回退,与 map-nodes 口径一致。
        // 审查 2026-09-08 A-10:一次查询同时判定存在/启用/单位——此前 404 判定不带 State 过滤,
        // 已禁用传感器不 404 还返回其历史曲线,与 SensorReadingEndpoints 口径不一
        var unit = await sensorQuery
            .Where(s => s.State)
            .Select(s => s.Model != null && s.Model.DataUnit != null
                ? s.Model.DataUnit
                : (s.Model != null && s.Model.Class != null ? s.Model.Class.DataUnit : null))
            .FirstOrDefaultAsync(ct);
        if (unit is null)
        {
            // 不存在 / 越权 / 已禁用,同形返回 404
            return Results.Json(ApiResponse<object>.Fail("传感器不存在"), statusCode: 404);
        }

        // 审查 2026-09-08 A-5:抽样下推 SQL(行号取模),不再全量物化(31 天≈26.7 万行)后内存抽样
        var fromText = Infrastructure.BeijingClock.Now.AddHours(-hours).ToString("yyyy-MM-dd HH:mm:ss");
        var points = (await db.Database
            .SqlQuery<SensorPointRow>($"""
                SELECT recorded_at AS time, value
                FROM (
                    SELECT recorded_at, value,
                           row_number() OVER (ORDER BY recorded_at) AS rn,
                           count(*) OVER () AS total
                    FROM sensor_readings
                    WHERE sensor_id = {sensorId}
                      AND recorded_at >= {fromText}::timestamp
                ) s
                WHERE s.rn = 1 OR s.rn = s.total
                   OR s.rn % GREATEST(1, ceil(s.total / 500.0)) = 0
                ORDER BY recorded_at
                """)
            .ToListAsync(ct)) as IReadOnlyList<SensorPointRow>;

        return Results.Ok(ApiResponse<SensorHistoryRow>.Ok(new SensorHistoryRow(IndustryScreenEndpoints.UnitText(unit), points)));
    }

    /// <summary>历史曲线单个采样点(时间升序)。</summary>
    public sealed record SensorPointRow(DateTime Time, double Value);

    /// <summary>历史曲线响应:单位随传感器模型,采样点最多 500 个。</summary>
    public sealed record SensorHistoryRow(string? Unit, IReadOnlyList<SensorPointRow> Points);
}
