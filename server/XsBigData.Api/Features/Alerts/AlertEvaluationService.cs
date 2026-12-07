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
/// 超限且超出静默期去重后落库为告警事件,落库即实时推送,再逐渠道通知。
/// 参与条件:State(台账启用) 且 AlertEnabled(设备级告警开关) 且配有阈值。
/// 静默期去重查 alert_events 而非内存缓存——重启安全;(target_type,target_id,occurred_at) 索引
/// + 时间条件天然触发分区裁剪,评估低频(分钟级),开销可忽略。持续超限 = 每静默期一条周期性提醒。
/// </summary>
public sealed class AlertEvaluationService(
    XsBigDataDbContext db,
    IEnumerable<IAlertNotifier> notifiers,
    IHubContext<AlertHub> hubContext,
    IOptions<AlertingOptions> options,
    ILogger<AlertEvaluationService> logger)
{
    // 审查 N-18(2026-09-09):通知器收口为只读列表,每轮评估不再重新枚举 DI 描述符
    private readonly IReadOnlyList<IAlertNotifier> notifierList = [.. notifiers];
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

    /// <summary>审查 XS-PERF-01:通知环节的事件级并发上限(对齐 SmsHttpNotifier 的 MaxDOP=4,温和值)。</summary>
    private const int NotifyMaxDop = 4;

    /// <summary>
    /// 通知补发兜底的宽限期(分钟):事件落库后通知正常在秒级完成,超时仍 Pending 才认定
    /// "通知回写被取消/宕机打断",避免与进行中的正常通知竞争造成重复短信。
    /// </summary>
    private const int NotifyBackstopGraceMinutes = 5;

    /// <summary>
    /// 通知补发兜底的回看下界(天):只补发最近一天内滞留 Pending 的事件——更早的视为历史遗留
    /// 不再重发(反复补发陈年告警只会骚扰接收人),同时把扫描面钉在最近一两个月分区上。
    /// </summary>
    private const int NotifyBackstopLookbackDays = 1;

    /// <summary>
    /// 执行一轮评估,返回新增事件数;-1 = 另一轮评估正在进行(本进程或另一实例,直接返回,不排队)。
    /// 审查 XS-PERF-01:锁内只做"评估 + 落库 + 实时推送"(快、且落库需锁保证不重复写),
    /// 逐渠道通知(慢、幂等、单条最长 10s)移到锁外,不再拖住周期循环、人工触发端点与数据库连接。
    /// </summary>
    public async Task<int> EvaluateAsync(CancellationToken ct, string source = AlertPushSources.Auto)
    {
        if (!await gate.WaitAsync(0, ct))
        {
            return -1;
        }

        List<AlertEvent> pendingNotify;
        List<AlertEvent> stalePending;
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
                    (created, pendingNotify, stalePending) = await EvaluateLockedAsync(ct, source);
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

        // 审查 XS-PERF-01:通知在锁与进程门外执行,锁持有时长与通知耗时解耦
        if (pendingNotify.Count > 0)
        {
            await NotifyBatchAsync(pendingNotify, ct);
        }

        // 通知补发兜底(审查 2026-09-28):NotifyBatchAsync 若在评估落库后、通知回写前被取消/宕机,
        // 事件 NotifyState 永远 Pending,短信静默缺失。每轮评估顺带把超时仍 Pending 的事件重走
        // 既有通知路径一次(本轮新事件 OccurredAt=now,天然不满足超时条件,不会与本批重复);
        // 补发成功由 NotifyBatchAsync 回写终态,失败仅记日志,下轮评估再试
        if (stalePending.Count > 0)
        {
            logger.LogWarning("发现 {Count} 条告警事件通知状态滞留 Pending,本轮评估顺带补发", stalePending.Count);
            await NotifyBatchAsync(stalePending, ct);
        }

        return created;
    }

    private async Task<(int Created, List<AlertEvent> ToNotify, List<AlertEvent> StalePending)> EvaluateLockedAsync(
        CancellationToken ct, string source)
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

        // 通知补发兜底(背景见 EvaluateAsync):扫超时仍 Pending 的事件复走通知。AsNoTracking 直读,
        // 通知路径只消费 Id/Content/OccurredAt;时间下界钉住扫描面,OccurredAt 边界兼触发分区裁剪。
        // 挂在早退之前:无新增事件的评估轮次同样执行补发
        var stalePending = await db.AlertEvents.AsNoTracking()
            .Where(e => e.NotifyState == AlertNotifyState.Pending
                && e.OccurredAt >= now.AddDays(-NotifyBackstopLookbackDays)
                && e.OccurredAt < now.AddMinutes(-NotifyBackstopGraceMinutes))
            .OrderBy(e => e.OccurredAt).ThenBy(e => e.Id)
            .ToListAsync(ct);

        if (events.Count == 0)
        {
            return (0, [], stalePending);
        }

        db.AlertEvents.AddRange(events);
        await db.SaveChangesAsync(ct);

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

        // 审查 2026-09-08 A-6:通知状态按终态分组批量回写(原每事件一次 ExecuteUpdate)
        // 审查 XS-PERF-01:通知本体移出锁外,由 EvaluateAsync 在解锁后调用;此处仅返回待通知事件
        return (events.Count, events, stalePending);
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

    /// <summary>
    /// 逐渠道分发并批量回写通知状态。本期单渠道;未来多渠道需引入独立通知记录表,再谈逐渠道状态。
    /// 审查 2026-09-08 A-6:回写按 (OccurredAt, 终态) 分组一次 UPDATE,谓词携带分区键 OccurredAt
    /// 触发分区裁剪(alert_events 主键为 (Id, OccurredAt),仅按 Id 过滤会扫全部月分区)。
    /// 审查 XS-PERF-01:事件之间受限并行(MaxDOP=4),事件内部仍逐渠道串行;方法在锁外被调用。
    /// </summary>
    private async Task NotifyBatchAsync(List<AlertEvent> events, CancellationToken ct)
    {
        var results = new System.Collections.Concurrent.ConcurrentBag<(AlertEvent Evt, AlertNotifyState State, string? Error, DateTime? NotifiedAt)>();
        await Parallel.ForEachAsync(
            events,
            new ParallelOptions { MaxDegreeOfParallelism = NotifyMaxDop, CancellationToken = ct },
            async (evt, token) =>
            {
                var state = AlertNotifyState.Pending;
                string? error = null;
                DateTime? notifiedAt = null;
                foreach (var notifier in notifierList)
                {
                    AlertSendResult result;
                    try
                    {
                        result = await notifier.SendAsync(evt.Content ?? string.Empty, token);
                    }
                    catch (OperationCanceledException) when (token.IsCancellationRequested)
                    {
                        throw;
                    }
                    catch (Exception ex)
                    {
                        logger.LogError(ex, "渠道 {Channel} 通知异常(事件 {EventId})", notifier.Channel, evt.Id);
                        result = AlertSendResult.Fail(ex.Message);
                    }

                    if (result.State == AlertNotifyState.Skipped)
                    {
                        logger.LogInformation("告警 {EventId} 通知被渠道跳过:{Reason}", evt.Id, result.Error);
                    }

                    state = result.State;
                    error = result.Error;
                    notifiedAt = result.State == AlertNotifyState.Sent ? Infrastructure.BeijingClock.Now : null;
                }

                results.Add((evt, state, error, notifiedAt));
            });

        // 回写按 (OccurredAt, 终态) 分组:正常评估单轮单 now(审查 N-2 的不变量保留),
        // 补发兜底复用本方法时事件可跨多个 OccurredAt——按 OccurredAt 一并分组,保证每条谓词
        // 仍以相等条件携带分区键(alert_events 主键 (Id, OccurredAt),裁剪保留,同 NotifyBatch 既有规则)。
        // 回写串行执行:此时连接已归还池,ExecuteUpdate 按需重开;并发共用同一 DbContext 不安全
        foreach (var group in results.GroupBy(r => (r.Evt.OccurredAt, r.State, r.Error, r.NotifiedAt)))
        {
            var ids = group.Select(r => r.Evt.Id).ToList();
            var occurredAt = group.Key.OccurredAt;
            await db.AlertEvents
                .Where(e => ids.Contains(e.Id) && e.OccurredAt == occurredAt)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(e => e.NotifyState, group.Key.State)
                    .SetProperty(e => e.NotifyError, group.Key.Error)
                    .SetProperty(e => e.NotifiedAt, group.Key.NotifiedAt), ct);
        }
    }


}
