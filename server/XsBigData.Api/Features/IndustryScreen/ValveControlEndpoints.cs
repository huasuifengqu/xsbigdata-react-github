using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.IndustryScreen;

/// <summary>
/// 阀门控制(审查 M-2 自 IndustryScreenEndpoints 拆分,职责内聚:单阀查询 + 命令下发)。
/// 设备远程控制:页面下发 → 落 control_logs → Migrator 的 ValveCommandRelayService 转发老库
/// yw_c_control_log_tbl(老采集机轮询消费) → 回读执行结果回写并联动 control_devices.on_off。
/// 命令维度为单个控制器 DeviceId(需 controller:control 权限);未关联通讯节点的控制器无法路由,回 409。
/// 灌溉 tab 点位、查询、下发三者统一按单个阀门(deviceId),不再按通讯节点聚合。
/// 查询与下发均按基地数据范围过滤(控制器 → 通讯节点 → 基地;越权与不存在同形返回)。
/// </summary>
public static class ValveControlEndpoints
{
    /// <summary>
    /// 命令下发查重 advisory lock 的类键(与 DeviceId 组成 (classid, key) 两段锁)。
    /// 审查 L-5:提为具名常量,防止后来者随手换号造成锁失配。
    /// 注意:migrator 侧 ValveCommandRelayService.RelayLockKey = 7_813_441_093 是另一把用途不同的
    /// 会话级锁(转发调度互斥),键位有意错开、互不冲突——两处数值不要"对齐"。
    /// </summary>
    private const int ValveCommandLockClass = 7_813_441;

    public static IEndpointRouteBuilder MapValveControlEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/industry-screen").WithTags("产业大屏子页");

        group.MapGet("/valve/{deviceId:int}", ValveAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<ValveRow>()
            .WithDataScopeEnforced();
        group.MapPost("/valve-command", ValveCommandAsync).RequirePermission(AppPermissions.ControllerControl)
            .ProducesEnvelope<ValveCommandResult>()
            .WithDataScopeEnforced();

        return app;
    }

    /// <summary>
    /// 单个控制器(灌溉 tab 点击某个阀门图标时弹窗的数据源):带当前开关态与在途命令。
    /// 与 /valve-command 的 DeviceId 维度对齐——点位、查询、下发三者统一按单个阀门,
    /// 避免"点一个阀却弹出同节点整组"造成的操作歧义。
    /// 未关联通讯节点的阀门由采集链路无法路由,此处直接回 409 并说明原因(前端据此展示只读),
    /// 好过让用户点了没反应、误判为功能故障。
    /// </summary>
    private static async Task<IResult> ValveAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct, int deviceId)
    {
        var since = Infrastructure.BeijingClock.Now.AddMinutes(-10);
        IQueryable<ControlDevice> query = db.ControlDevices.AsNoTracking().Where(c => c.Id == deviceId && c.State);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<ControlDevice>(c => (int?)c.CommDevice!.BaseId) is { } inScope)
        {
            query = query.Where(inScope);
        }

        var valve = await query
            .Select(c => new
            {
                c.Id,
                c.Name,
                c.OnOff,
                c.TravelOperation,
                c.CommDeviceId,
                // 在途命令:近 10 分钟内下发且未回读结果
                Pending = db.ControlLogs.Any(l =>
                    l.DeviceId == c.Id
                    && l.ExecutedAt == null
                    && l.CreateTime >= since),
            })
            .FirstOrDefaultAsync(ct);

        if (valve is null)
        {
            return Results.Json(ApiResponse<object>.Fail("阀门不存在或已禁用"), statusCode: 404);
        }

        if (valve.CommDeviceId is null)
        {
            return Results.Json(
                ApiResponse<object>.Fail("该阀门未关联通讯节点,无法远程控制"),
                statusCode: StatusCodes.Status409Conflict);
        }

        return Results.Ok(ApiResponse<ValveRow>.Ok(
            new ValveRow(valve.Id, valve.Name, valve.OnOff, valve.Pending, valve.TravelOperation)));
    }

    /// <summary>
    /// 阀门命令下发(原版 sendCtrlCommand 复刻):校验 + 落 control_logs,
    /// 由 Migrator 命令转发作业写老库 yw_c_control_log_tbl(老采集机轮询消费)后回读结果。
    /// </summary>
    private static async Task<IResult> ValveCommandAsync(
        ValveCommandRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        // 指令白名单(老系统 ActOrder 枚举)
        if (req.ActOrder is not ("AC-OPEN" or "AC-CLOSE" or "AC-STOP"))
        {
            return Results.Json(ApiResponse<object>.Fail("非法指令"), statusCode: 400);
        }

        // 目标控制器必须存在、启用且已经关联通讯节点,否则命令无法由采集链路路由;按基地数据范围兜底
        IQueryable<ControlDevice> deviceQuery = db.ControlDevices.AsNoTracking()
            .Where(c => c.Id == req.DeviceId && c.State && c.CommDeviceId != null);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<ControlDevice>(c => (int?)c.CommDevice!.BaseId) is { } inScope)
        {
            deviceQuery = deviceQuery.Where(inScope);
        }

        var device = await deviceQuery
            .Select(c => new { c.Id, c.Name })
            .FirstOrDefaultAsync(ct);
        if (device is null)
        {
            return Results.Json(ApiResponse<object>.Fail("控制器不存在、已禁用或未关联通讯节点"), statusCode: 404);
        }

        // 同一控制器的并发请求先取事务级 advisory lock,再查重并落库，避免两次请求同时穿透 AnyAsync。
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock({ValveCommandLockClass}, {req.DeviceId})", ct);

        // 防重复:同控制器仍有 10 分钟内的未完成命令时拒绝,避免采集链路积压相互覆盖
        var now = Infrastructure.BeijingClock.Now;
        var dup = await db.ControlLogs.AsNoTracking()
            .AnyAsync(l => l.DeviceId == req.DeviceId
                && l.ExecutedAt == null
                && l.CreateTime >= now.AddMinutes(-10), ct);
        if (dup)
        {
            return Results.Json(ApiResponse<object>.Fail("已有在途命令执行中,请稍候"), statusCode: 409);
        }

        var log = new ControlLog
        {
            DeviceId = req.DeviceId,
            ActOrder = req.ActOrder,
            CreatorId = http.User.CurrentUserId,
        };
        db.ControlLogs.Add(log);
        await db.SaveChangesAsync(ct);
        await audit.LogAsync(
            http.User.CurrentUserId,
            http.User.CurrentUserName,
            "阀门控制",
            $"向控制器 {device.Name} 下发了 {CommandLabel(req.ActOrder)} 指令（命令 {log.Id}）",
            ct);
        await transaction.CommitAsync(ct);

        return Results.Ok(ApiResponse<ValveCommandResult>.Ok(new ValveCommandResult(log.Id)));
    }

    /// <summary>阀门命令中文名称（审计日志展示）。</summary>
    internal static string CommandLabel(string actOrder) => actOrder switch
    {
        "AC-OPEN" => "开启",
        "AC-CLOSE" => "关闭",
        "AC-STOP" => "停止",
        _ => actOrder,
    };

    /// <summary>阀门命令下发请求。</summary>
    public sealed record ValveCommandRequest(int DeviceId, string ActOrder);

    /// <summary>阀门命令下发结果(POST /api/industry-screen/valve-command)。</summary>
    public sealed record ValveCommandResult(long Id);

    /// <summary>节点控制器行(带当前开关态与在途命令标记)。</summary>
    public sealed record ValveRow(int Id, string Name, bool OnOff, bool Pending, string? TravelOperation);
}
