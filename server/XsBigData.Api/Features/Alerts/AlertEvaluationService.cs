using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Alerting;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Alerts;

/// <summary>
/// 传感器阈值告警评估:取回看窗口内每台传感器的最新读数,与 UpLimit/DownLimit 比较,
/// 超限且超出静默期去重后落库为告警事件,落库即实时推送,并同步落通知任务。
/// 参与条件:State(台账启用) 且 AlertEnabled(设备级告警开关) 且配有阈值。
/// 静默期去重查 alert_events 而非内存缓存——重启安全;(target_type,target_id,occurred_at) 索引
/// + 时间条件天然触发分区裁剪,评估低频(分钟级),开销可忽略。持续超限 = 每静默期一条周期性提醒。
/// 审查修复 2026-12-10 P2-1:评估不再直接发送通知,改为事件提交时同步落通知任务
/// (见 <see cref="AlertNotificationDispatcher"/>),由派发服务原子领取后发送——
/// 消除"失败即终态不再补发"的漏发与"无领取动作"的重复发送。
/// </summary>
public sealed class AlertEvaluationService(
    XsBigDataDbContext db,
    AlertNotificationDispatcher dispatcher,
    IHubContext<AlertHub> hubContext,
    IOptions<AlertingOptions> options,
    ILogger<AlertEvaluationService> logger)
{
    /// <summary>手动触发端点与后台周期可能并发:互斥门防止同一超限被双写。
    /// 服务为 Scoped 注册,实例字段门对每轮评估各新建一个,互斥失效;改 static 跨实例共享(单实例部署有效;
    /// 多实例部署由下方数据库 advisory lock 兜底,审查 L-10)。</summary>
    private static readonly SemaphoreSlim gate = new(1, 1);

    /// <summary>
    /// 告警评估 advisory lock 键(审查 L-10):(classid, key) 两段会话级锁。classid 与阀门控制
    /// (ValveCommandLockClass = 7_813_441)及 migrator 转发调度锁(7_813_441_093)有意错开,互不冲突。
    /// </summary>
    private const int AdvisoryLockClass = 7_813_442;

    private const int AdvisoryLockKey = 1;

    /// <summary>
    /// 执行一轮评估,返回新增事件数;-1 = 另一轮评估正在进行(本进程或另一实例,直接返回,不排队)。
    /// 审查 XS-PERF-01:锁内只做"评估 + 落库 + 建通知任务 + 实时推送"(快、且落库需锁保证不重复写),
    /// 通知发送(慢、单条最长 10s)由派发服务独立承担,不再拖住周期循环、人工触发端点与数据库连接。
    /// </summary>
    public async Task<int> EvaluateAsync(CancellationToken ct, string source = AlertPushSources.Auto)
    {
        if (!await gate.WaitAsync(0, ct))
        {
            return -1;
        }

        int created;
        try
        {
            // 审查 L-10:进程内静态门之上叠加 PG 会话级 try-advisory-lock——多实例部署时各进程的
            // 内存门互不可见,由数据库锁保证全局同一时刻只有一轮评估;会话锁要求连接持续打开,
            // 评估期间显式 Open/Close(池化上下文按惯例仅归还时重置)
            await db.Database.OpenConnectionAsync(ct);
            try
            {
                var acquired = await db.Database.SqlQuery<bool>($"""
                    SELECT pg_try_advisory_lock({AdvisoryLockClass}, {AdvisoryLockKey}) AS "Value"
                    """).SingleAsync(ct);
                if (!acquired)
                {
                    return -1;
                }

                try
                {
                    created = await EvaluateLockedAsync(ct, source);
                }
                finally
                {
                    // 审查 XS-PERF-07:收尾解锁语句不随调用方取消而跳过(请求中止/停机时 ct 已取消,
                    // 用它下发解锁只会漏发,靠连接归还会话重置兜底属于延长持锁)
                    await db.Database.SqlQuery<bool>($"""
                        SELECT pg_advisory_unlock({AdvisoryLockClass}, {AdvisoryLockKey}) AS "Value"
                        """).SingleAsync(CancellationToken.None);
                }
            }
            finally
            {
                await db.Database.CloseConnectionAsync();
            }
        }
        finally
        {
            gate.Release();
        }

        return created;
    }

    private async Task<int> EvaluateLockedAsync(CancellationToken ct, string source)
    {
        var opt = options.Value;
        var now = Infrastructure.BeijingClock.Now;
        // 坑:原生 SQL 的 DateTime 参数 Npgsql 一律按 timestamptz 推断(只收 UTC),
        // 与库内 timestamp(北京时间本地语义)不匹配;以文本参数 + ::timestamp 显式转换绕开 Kind 校验
        var sinceText = now.AddMinutes(-opt.RecentWindowMinutes).ToString("yyyy-MM-dd HH:mm:ss");
        var quietSince = now.AddMinutes(-opt.QuietPeriodMinutes);

        // 每台传感器最新读数:原生 DISTINCT ON 走 (sensor_id, recorded_at) 索引,
        // recorded_at >= since 触发分区裁剪(只碰最近一两个月分区)。
        // 列名保持 snake_case:SqlQuery<未映射类型> 按命名约定(UseSnakeCaseNamingConvention)对列
        var latestReadings = await db.Database.SqlQuery<LatestReading>($"""
            SELECT DISTINCT ON (r.sensor_id)
                   r.sensor_id,
                   r.value,
                   r.recorded_at
            FROM sensor_readings r
            WHERE r.recorded_at >= {sinceText}::timestamp
            ORDER BY r.sensor_id, r.recorded_at DESC
            """).ToListAsync(ct);

        // 参与评估的传感器台账(量级小,内存 join);单位取型号优先、类别兜底(告警文案带单位)
        var sensors = await db.Sensors
            .Where(s => s.State && s.AlertEnabled && (s.UpLimit != null || s.DownLimit != null))
            .Select(s => new
            {
                s.Id,
                s.Code,
                s.Name,
                s.UpLimit,
                s.DownLimit,
                DataUnit = s.Model!.DataUnit != null ? s.Model.DataUnit : s.Model.Class!.DataUnit,
            })
            .ToListAsync(ct);
        var sensorMap = sensors.ToDictionary(s => s.Id);

        // 批量取静默期内已产生过告警的 (传感器, 类型) 集合,内存比对代替循环内逐条 AnyAsync(N+1)
        var quietKeys = await db.AlertEvents.AsNoTracking()
            .Where(e => e.TargetType == AlertTargetType.Sensor && e.OccurredAt >= quietSince)
            .Select(e => new { e.TargetId, e.AlertType })
            .ToListAsync(ct);
        var suppressedKeys = quietKeys
            .Select(k => (k.TargetId, k.AlertType))
            .ToHashSet();

        // 先收集本轮全部新增事件:AddRange + 单次 SaveChanges,不再逐事件落库
        var events = new List<AlertEvent>();
        foreach (var reading in latestReadings)
        {
            if (!sensorMap.TryGetValue(reading.SensorId, out var sensor))
            {
                continue;
            }

            var (alertType, threshold) = Classify(reading.Value, sensor.UpLimit, sensor.DownLimit);
            if (alertType is null)
            {
                continue;
            }

            if (suppressedKeys.Contains((sensor.Id, alertType.Value)))
            {
                continue;
            }

            // alertType 非 null 蕴含 threshold 非 null(Classify 同源判定),局部变量消警告
            var thresholdValue = threshold.GetValueOrDefault();
            var unit = sensor.DataUnit ?? string.Empty;
            var content = alertType == AlertType.OverUpper
                ? $"[{sensor.Name}({sensor.Code})] 读数 {reading.Value:F2}{unit} 超过上限 {thresholdValue:F2}{unit}"
                : $"[{sensor.Name}({sensor.Code})] 读数 {reading.Value:F2}{unit} 低于下限 {thresholdValue:F2}{unit}";
            events.Add(new AlertEvent
            {
                TargetType = AlertTargetType.Sensor,
                TargetId = sensor.Id,
                TargetName = sensor.Name,
                AlertType = alertType.Value,
                Value = reading.Value,
                Threshold = threshold,
                Content = content,
                OccurredAt = now,
            });
        }

        if (events.Count == 0)
        {
            return 0;
        }

        var hasRecipients = dispatcher.HasAnyRecipient;
        if (!hasRecipients)
        {
            foreach (var evt in events)
            {
                evt.NotifyState = AlertNotifyState.Skipped;
                evt.NotifyError = "渠道未启用或无收件人";
            }
        }

        // 第一次保存分配事件 ID，第二次保存任务。两次保存共用一个事务，提交后才对外推送。
        await using (var transaction = await db.Database.BeginTransactionAsync(ct))
        {
            db.AlertEvents.AddRange(events);
            await db.SaveChangesAsync(ct);
            if (hasRecipients)
            {
                await dispatcher.CreateTasksAsync(events, now, ct);
            }

            await transaction.CommitAsync(ct);
        }

        // 审查 2026-09-08 A-6:baseId 一次批量解析(原每事件一次查询);推送为本地 WebSocket 写,保留逐条
        var targetIds = events.Select(e => e.TargetId).Distinct().ToList();
        var baseIdMap = await db.Sensors.AsNoTracking()
            .Where(s => targetIds.Contains(s.Id))
            .Select(s => new { s.Id, BaseId = (int?)s.CommDevice!.BaseId })
            .ToDictionaryAsync(x => x.Id, x => x.BaseId ?? 0, ct);

        foreach (var evt in events)
        {
            // 落库即推、只推一次、不等短信:短信逐人串行+10s 超时会拖住推送;
            // 推送时 NotifyState 仍为 Pending,前端收到后 debounce 拉库拿终态
            await PushAsync(evt, baseIdMap.GetValueOrDefault(evt.TargetId), source, ct);
        }

        return events.Count;
    }

    /// <summary>超限判定(严格不等:压线不告警);优先报上限。</summary>
    private static (AlertType? Type, double? Threshold) Classify(double value, double? upLimit, double? downLimit)
    {
        if (upLimit.HasValue && value > upLimit.Value)
        {
            return (AlertType.OverUpper, upLimit);
        }

        if (downLimit.HasValue && value < downLimit.Value)
        {
            return (AlertType.BelowLower, downLimit);
        }

        return (null, null);
    }

    /// <summary>实时推送(失败只记日志,不影响评估/通知主流程)。载荷附归属基地 id。</summary>
    private async Task PushAsync(AlertEvent evt, int baseId, string source, CancellationToken ct)
    {
        try
        {
            // baseId 由调用方批量解析(直连解析不出回 0,视为全域告警)
            // 安全审查 H-2(2026-09-10):按基地定向取代 Clients.All——完整载荷(设备名/读数/阈值/文案)
            // 只发往可见该基地的连接(base:{id} + 全域账号 base:all;baseId=0 仅全域组 base:0),
            // 前端 signalr.ts 的基地过滤降级为双保险
            if (baseId == 0)
            {
                await hubContext.Clients.Group(AlertHub.GroupGlobal)
                    .SendAsync(AlertHub.AlertMethod, new AlertPushed(evt.ToPushRow(baseId), source), ct);
            }
            else
            {
                await hubContext.Clients.Groups(AlertHub.GroupForBase(baseId), AlertHub.GroupAll)
                    .SendAsync(AlertHub.AlertMethod, new AlertPushed(evt.ToPushRow(baseId), source), ct);
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "告警实时推送失败(事件 {EventId})", evt.Id);
        }
    }
}
