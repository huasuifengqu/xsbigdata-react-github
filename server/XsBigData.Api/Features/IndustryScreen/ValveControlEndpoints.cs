using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.IndustryScreen;

/// <summary>
/// 阀门控制(审查 M-2 自 IndustryScreenEndpoints 拆分,职责内聚:单阀查询 + 命令下发 + 裁定)。
/// 设备远程控制:页面下发 → 落 control_logs → Migrator 的 Relay 转发老库
/// yw_c_control_log_tbl(老采集机轮询消费) → 回读执行结果回写并联动 control_devices.on_off。
/// 命令维度为单个控制器 DeviceId(需 controller:control 权限);未关联通讯节点的控制器无法路由,回 409。
/// 灌溉 tab 点位、查询、下发三者统一按单个阀门(deviceId),不再按通讯节点聚合。
/// 查询与下发均按基地数据范围过滤(控制器 → 通讯节点 → 基地;越权与不存在同形返回)。
/// S4-01 起:每设备最多一条活动命令(pending/dispatching/dispatched/unverified),
/// 超过原 10 分钟窗口仍未完结即转“待核对”并继续占用设备,直至授权裁定。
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

    /// <summary>原十分钟窗口:超过仍未完结的活动命令转待核对并继续占用设备。</summary>
    internal static readonly TimeSpan InFlightWindow = TimeSpan.FromMinutes(10);

    public static IEndpointRouteBuilder MapValveControlEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/industry-screen").WithTags("产业大屏子页");

        group.MapGet("/valve/{deviceId:int}", ValveAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<ValveRow>()
            .WithDataScopeEnforced();
        group.MapGet("/valve/{deviceId:int}/commands", HistoryAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<IReadOnlyList<ValveCommandHistoryRow>>()
            .WithDataScopeEnforced();
        group.MapPost("/valve-command", ValveCommandAsync).RequirePermission(AppPermissions.ControllerControl)
            .ProducesEnvelope<ValveCommandResult>()
            .WithDataScopeEnforced();
        group.MapPost("/valve-command/{commandId:long}/adjudicate", AdjudicateAsync)
            .RequirePermission(AppPermissions.ControllerControl)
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
        IQueryable<ControlDevice> query = db.ControlDevices.AsNoTracking().Where(c => c.Id == deviceId && c.State);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<ControlDevice>(c => (int?)c.CommDevice!.BaseId) is { } inScope)
        {
            query = query.Where(inScope);
        }

        var valve = await query
            .Select(c => new { c.Id, c.Name, c.OnOff, c.TravelOperation, c.CommDeviceId })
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

        // S4-01:读取时顺手把超过十分钟窗口的活动命令标为待核对(幂等、按设备走索引),
        // 让页面看到原因而不是"永远在途"。
        await MarkOverdueAsync(db, deviceId, ct);

        var active = await ReadActiveAsync(db, deviceId, ct);
        return Results.Ok(ApiResponse<ValveRow>.Ok(new ValveRow(
            valve.Id,
            valve.Name,
            valve.OnOff,
            active is not null,
            valve.TravelOperation,
            active?.State ?? ValveCommandStates.Idle,
            ValveCommandStates.Label(active?.State ?? ValveCommandStates.Idle),
            active?.Id,
            active?.ActOrder,
            active?.CreateTime,
            active?.HoldReason,
            active?.Overdue ?? false)));
    }

    /// <summary>
    /// 单阀命令历史(S4-01):升级期被作废的命令、待核对命令、已完结命令都保留可查,
    /// 供操作员核对与页面展示裁定记录。
    /// </summary>
    private static async Task<IResult> HistoryAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct, int deviceId, int? limit)
    {
        IQueryable<ControlDevice> deviceQuery = db.ControlDevices.AsNoTracking().Where(c => c.Id == deviceId);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<ControlDevice>(c => (int?)c.CommDevice!.BaseId) is { } inScope)
        {
            deviceQuery = deviceQuery.Where(inScope);
        }

        if (!await deviceQuery.AnyAsync(ct))
        {
            return Results.Json(ApiResponse<object>.Fail("阀门不存在或已禁用"), statusCode: 404);
        }

        var take = Math.Clamp(limit ?? 20, 1, 100);
        var rows = await db.ControlLogs.AsNoTracking()
            .Where(l => l.DeviceId == deviceId)
            .OrderByDescending(l => l.Id)
            .Take(take)
            .Select(l => new
            {
                l.Id,
                l.ActOrder,
                l.DispatchState,
                l.ExecuteResult,
                l.CreateTime,
                l.DispatchedAt,
                l.ExecutedAt,
                l.DispatchHoldReason,
                l.ReconciledBy,
                l.ReconciledAt,
                l.ReconcileBasis,
                l.SupersededBy,
                l.SupersedeReason,
            })
            .ToListAsync(ct);

        return Results.Ok(ApiResponse<IReadOnlyList<ValveCommandHistoryRow>>.Ok(
            rows.Select(r => new ValveCommandHistoryRow(
                r.Id,
                r.ActOrder,
                r.DispatchState,
                ValveCommandStates.Label(r.DispatchState),
                r.ExecuteResult,
                r.CreateTime,
                r.DispatchedAt,
                r.ExecutedAt,
                r.DispatchHoldReason,
                r.ReconciledBy,
                r.ReconciledAt,
                r.ReconcileBasis,
                r.SupersededBy,
                r.SupersedeReason)).ToList()));
    }

    /// <summary>
    /// 阀门命令下发(原版 sendCtrlCommand 复刻):校验 + 落 control_logs,
    /// 由 Migrator 命令转发作业写老库 yw_c_control_log_tbl(老采集机轮询消费)后回读结果。
    /// S4-01:同设备任意活动命令(不论是否超过十分钟)都拒绝新命令;数据库唯一索引兜底。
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

        await MarkOverdueAsync(db, req.DeviceId, ct);
        var active = await ReadActiveAsync(db, req.DeviceId, ct);
        if (active is not null)
        {
            await transaction.RollbackAsync(ct);
            return Results.Json(
                ApiResponse<object>.Fail(ConflictMessage(active)),
                statusCode: StatusCodes.Status409Conflict);
        }

        var log = new ControlLog
        {
            DeviceId = req.DeviceId,
            ActOrder = req.ActOrder,
            CreatorId = http.User.CurrentUserId,
        };
        db.ControlLogs.Add(log);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
                                           {
                                               SqlState: PostgresErrorCodes.UniqueViolation,
                                               ConstraintName: "ux_control_logs_device_active",
                                           })
        {
            // 绕过 API 的旧写入方在锁外插入了活动命令:数据库约束是最后一道闸。
            db.Entry(log).State = EntityState.Detached;
            await transaction.RollbackAsync(ct);
            return Results.Json(
                ApiResponse<object>.Fail("同设备已有活动命令,请刷新后重试"),
                statusCode: StatusCodes.Status409Conflict);
        }

        await audit.LogAsync(
            http.User.CurrentUserId,
            http.User.CurrentUserName,
            "阀门控制",
            $"向控制器 {device.Name} 下发了 {CommandLabel(req.ActOrder)} 指令（命令 {log.Id}）",
            ct);
        await transaction.CommitAsync(ct);

        return Results.Ok(ApiResponse<ValveCommandResult>.Ok(
            new ValveCommandResult(log.Id, ValveCommandStates.Pending, ValveCommandStates.Label(ValveCommandStates.Pending))));
    }

    /// <summary>
    /// 待核对裁定(S4-01):老库是否接单无法自证时,由操作员依据现场证据给出终态,
    /// 解除设备挂起。必须成功/失败二选一并留痕裁定依据,不允许"静默放行"。
    /// </summary>
    private static async Task<IResult> AdjudicateAsync(
        long commandId, ValveAdjudicationRequest req, XsBigDataDbContext db, HttpContext http,
        AuditService audit, DataScopeContext scopeCtx, CancellationToken ct)
    {
        if (req.Outcome is not ("success" or "failure"))
        {
            return Results.Json(ApiResponse<object>.Fail("裁定结果只能是 success 或 failure"), statusCode: 400);
        }

        var basis = req.Basis?.Trim();
        if (string.IsNullOrWhiteSpace(basis) || basis.Length > 200)
        {
            return Results.Json(ApiResponse<object>.Fail("裁定依据必填且不超过 200 字"), statusCode: 400);
        }

        var log = await db.ControlLogs.AsNoTracking().FirstOrDefaultAsync(l => l.Id == commandId, ct);
        if (log is null)
        {
            return Results.Json(ApiResponse<object>.Fail("命令不存在"), statusCode: 404);
        }

        IQueryable<ControlDevice> deviceQuery = db.ControlDevices.AsNoTracking()
            .Where(c => c.Id == log.DeviceId && c.State);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<ControlDevice>(c => (int?)c.CommDevice!.BaseId) is { } inScope)
        {
            deviceQuery = deviceQuery.Where(inScope);
        }

        var deviceName = await deviceQuery.Select(c => c.Name).FirstOrDefaultAsync(ct);
        if (deviceName is null)
        {
            return Results.Json(ApiResponse<object>.Fail("命令不存在"), statusCode: 404);
        }

        if (log.ExecutedAt is not null)
        {
            return Results.Json(ApiResponse<object>.Fail("命令已完结,无需裁定"), statusCode: StatusCodes.Status409Conflict);
        }

        if (log.SupersededAt is not null)
        {
            return Results.Json(ApiResponse<object>.Fail("命令已作废,无需裁定"), statusCode: StatusCodes.Status409Conflict);
        }

        if (log.DispatchState != ValveCommandStates.Unverified)
        {
            return Results.Json(ApiResponse<object>.Fail("仅待核对命令可裁定"), statusCode: StatusCodes.Status409Conflict);
        }

        var result = req.Outcome == "success" ? "1" : "7";
        var now = BeijingClock.Now;
        var operatorId = http.User.CurrentUserId;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var updated = await db.ControlLogs
            .Where(l => l.Id == commandId && l.ExecutedAt == null && l.SupersededAt == null
                && l.DispatchState == ValveCommandStates.Unverified)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(l => l.ExecuteResult, result)
                .SetProperty(l => l.ExecutedAt, now)
                .SetProperty(l => l.DispatchHoldReason, (string?)null)
                .SetProperty(l => l.ReconciledBy, operatorId)
                .SetProperty(l => l.ReconciledAt, now)
                .SetProperty(l => l.ReconcileBasis, basis), ct);
        if (updated == 0)
        {
            await transaction.RollbackAsync(ct);
            return Results.Json(ApiResponse<object>.Fail("命令已完结、已作废或不再待核对,无需裁定"),
                statusCode: StatusCodes.Status409Conflict);
        }

        await audit.LogAsync(
            operatorId,
            http.User.CurrentUserName,
            "阀门控制",
            $"裁定命令 {log.Id}（控制器 {deviceName}）为 {(req.Outcome == "success" ? "成功完结" : "失败完结")}，依据：{basis}",
            ct);

        var state = await db.ControlLogs.Where(l => l.Id == commandId).Select(l => l.DispatchState).SingleAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(ApiResponse<ValveCommandResult>.Ok(new ValveCommandResult(
            commandId, state, ValveCommandStates.Label(state))));
    }

    /// <summary>超窗活动命令转待核对:只补原因,不改结论,不解除设备占用。</summary>
    private static async Task MarkOverdueAsync(XsBigDataDbContext db, int deviceId, CancellationToken ct)
    {
        // 时间边界在库内计算:create_time 是北京墙钟(无时区),now() AT TIME ZONE 'Asia/Shanghai'
        // 得到同一口径;也避免 DateTime 参数被 Npgsql 推断为 timestamptz。
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE control_logs
            SET dispatch_hold_reason = CASE
                    WHEN dispatched_at IS NOT NULL THEN '已派发超过 10 分钟未收到执行结果，需核对老库回执'
                    ELSE '受理超过 10 分钟未完成派发，需核对老库是否接单' END
            WHERE device_id = {deviceId}
              AND dispatch_hold_reason IS NULL
              AND executed_at IS NULL
              AND superseded_at IS NULL
              AND create_time < (now() AT TIME ZONE 'Asia/Shanghai') - interval '10 minutes'
            """, ct);
    }

    private static async Task<ActiveCommand?> ReadActiveAsync(XsBigDataDbContext db, int deviceId, CancellationToken ct)
    {
        var cutoff = BeijingClock.Now - InFlightWindow;
        return await db.ControlLogs.AsNoTracking()
            .Where(l => l.DeviceId == deviceId && ValveCommandStates.ActiveStates.Contains(l.DispatchState))
            .OrderByDescending(l => l.Id)
            .Select(l => new ActiveCommand(
                l.Id,
                l.DispatchState,
                l.ActOrder,
                l.CreateTime,
                l.DispatchHoldReason,
                l.CreateTime < cutoff))
            .FirstOrDefaultAsync(ct);
    }

    private static string ConflictMessage(ActiveCommand active) => active.State switch
    {
        ValveCommandStates.Unverified =>
            $"同设备命令 {active.Id} 待核对（{active.HoldReason}），请先裁定后重试",
        ValveCommandStates.Dispatching =>
            $"同设备命令 {active.Id} 正在派发，请稍候",
        _ => "已有在途命令执行中,请稍候",
    };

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
    public sealed record ValveCommandResult(long Id, string State, string StateLabel);

    /// <summary>待核对命令的授权裁定请求。</summary>
    public sealed record ValveAdjudicationRequest(string Outcome, string Basis);

    /// <summary>节点控制器行(带当前活动命令、状态与待核对原因)。</summary>
    public sealed record ValveRow(
        int Id,
        string Name,
        bool OnOff,
        bool Pending,
        string? TravelOperation,
        string State,
        string StateLabel,
        long? ActiveCommandId,
        string? ActiveActOrder,
        DateTime? ActiveCreatedAt,
        string? HoldReason,
        bool Overdue);

    /// <summary>单阀命令历史行(S4-01,含作废与裁定留痕)。</summary>
    public sealed record ValveCommandHistoryRow(
        long Id,
        string ActOrder,
        string State,
        string StateLabel,
        string? ExecuteResult,
        DateTime CreateTime,
        DateTime? DispatchedAt,
        DateTime? ExecutedAt,
        string? HoldReason,
        int? ReconciledBy,
        DateTime? ReconciledAt,
        string? ReconcileBasis,
        long? SupersededBy,
        string? SupersedeReason);

    private sealed record ActiveCommand(
        long Id,
        string State,
        string ActOrder,
        DateTime CreateTime,
        string? HoldReason,
        bool Overdue);
}
