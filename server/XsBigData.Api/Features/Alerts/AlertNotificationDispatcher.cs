using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;
using NpgsqlTypes;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Infrastructure.Alerting;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Alerts;

/// <summary>
/// 告警通知任务派发(审查修复 2026-12-10 P2-1)。
/// <para>原实现的三处缺口:① 短信失败写 Failed 后补发轮次不再选中(漏发);② 通知在评估锁释放后
/// 发送、发送前没有持久化领取动作,后台评估与人工评估可能选中同一批待补发记录(重复);
/// ③ 网关已受理但本地状态未写回时仍会重发(重复)。</para>
/// <para>本服务把"发过一次"变成可仲裁的事实:<c>FOR UPDATE SKIP LOCKED</c> 原子领取并记租约,
/// 多个发送方(含多实例)不会领到同一行;发送结果按可重试/永久/未知三分类落终态;
/// 重试有上限与指数退避;发送方崩溃后仅幂等渠道可自动补发。</para>
/// </summary>
public sealed class AlertNotificationDispatcher(
    XsBigDataDbContext db,
    IEnumerable<IAlertNotifier> notifiers,
    IOptions<AlertNotifyOptions> options,
    ILogger<AlertNotificationDispatcher> logger)
{
    private readonly IReadOnlyList<IAlertNotifier> notifierList = [.. notifiers];

    /// <summary>
    /// 事件落库时同步创建任务(与事件同事务):按 (事件, 渠道, 收件人) 幂等落行,
    /// 唯一索引兜底防重。渠道未启用/无收件人时不落任务,事件级状态由调用方记 Skipped。
    /// </summary>
    public async Task<int> CreateTasksAsync(
        IReadOnlyList<AlertEvent> events, DateTime now, CancellationToken ct)
    {
        var created = 0;
        foreach (var evt in events)
        {
            foreach (var notifier in notifierList)
            {
                foreach (var recipient in notifier.Recipients)
                {
                    db.AlertNotificationTasks.Add(new AlertNotificationTask
                    {
                        EventId = evt.Id,
                        EventOccurredAt = evt.OccurredAt,
                        Channel = notifier.Channel,
                        Recipient = recipient,
                        Content = evt.Content ?? string.Empty,
                        State = AlertNotificationTaskState.Pending,
                        Attempts = 0,
                        NextAttemptAt = now,
                        IdempotencyKey = BuildIdempotencyKey(evt.Id, notifier.Channel, recipient),
                        CreateTime = now,
                        UpdateTime = now,
                    });
                    created++;
                }
            }
        }

        if (created > 0)
        {
            // 调用方在事件保存事务中调用，两次保存一起提交。
            await db.SaveChangesAsync(ct);
        }

        return created;
    }

    /// <summary>本轮是否有可发送的任务(渠道全未启用时事件直接记 Skipped,不进派发)。</summary>
    public bool HasAnyRecipient => notifierList.Any(n => n.Recipients.Count > 0);

    /// <summary>派发一轮，返回成功发送并确认的任务数。</summary>
    public async Task<int> DispatchOnceAsync(CancellationToken ct)
    {
        var opt = options.Value;
        var idempotentChannels = notifierList.Where(n => n.SupportsIdempotency).Select(n => n.Channel).ToArray();
        var sent = 0;
        for (var i = 0; i < opt.BatchSize; i++)
        {
            var token = Guid.NewGuid().ToString("N");
            var task = await ClaimNextAsync(token, opt, idempotentChannels, ct);
            if (task is null)
            {
                break;
            }

            var result = await SendAsync(task, ct);
            var settled = await SettleAsync(task, token, result, opt, ct);
            if (settled && result.Outcome == AlertSendOutcome.Sent)
            {
                sent++;
            }
        }

        return sent;
    }

    private async Task<ClaimedTask?> ClaimNextAsync(
        string token, AlertNotifyOptions opt, string[] idempotentChannels, CancellationToken ct)
    {
        // 每次只领即将发送的一条，避免任务在批内等待时租约到期。
        // 原生 SQL 没有实体属性提供映射，显式绑定数据库的北京时间墙钟类型。
        var now = new NpgsqlParameter("dispatch_now", NpgsqlDbType.Timestamp) { Value = Infrastructure.BeijingClock.Now };
        var claimed = await db.Database.SqlQuery<ClaimedTask>($"""
            WITH clock AS (SELECT {now} AS now),
            candidate AS (
                SELECT task.id,
                    task.state = {(int)AlertNotificationTaskState.Claimed}
                        AND (task.attempts >= {opt.MaxAttempts} OR NOT (task.channel = ANY({idempotentChannels}))) AS suppress_resend
                FROM alert_notification_tasks task CROSS JOIN clock
                WHERE (task.state IN ({(int)AlertNotificationTaskState.Pending}, {(int)AlertNotificationTaskState.RetryableFailure})
                        AND task.next_attempt_at <= clock.now)
                   OR (task.state = {(int)AlertNotificationTaskState.Claimed} AND task.lease_until <= clock.now)
                ORDER BY task.next_attempt_at, task.id
                LIMIT 1
                FOR UPDATE OF task SKIP LOCKED
            )
            UPDATE alert_notification_tasks task
            SET state = {(int)AlertNotificationTaskState.Claimed},
                attempts = task.attempts + CASE WHEN candidate.suppress_resend THEN 0 ELSE 1 END,
                lease_until = clock.now + make_interval(secs => {opt.LeaseSeconds}),
                lease_token = {token},
                last_attempt_at = CASE WHEN candidate.suppress_resend THEN task.last_attempt_at ELSE clock.now END,
                update_time = clock.now
            FROM candidate, clock
            WHERE task.id = candidate.id
            RETURNING task.id, task.event_id, task.event_occurred_at, task.channel, task.recipient,
                task.content, task.idempotency_key, task.attempts, candidate.suppress_resend
            """).ToListAsync(ct);
        return claimed.SingleOrDefault();
    }

    private async Task<AlertSendResult> SendAsync(ClaimedTask task, CancellationToken ct)
    {
        if (task.SuppressResend)
        {
            return AlertSendResult.Unknown("发送租约已过期，上次发送结果未知");
        }

        var notifier = notifierList.FirstOrDefault(n => n.Channel == task.Channel);
        if (notifier is null)
        {
            return AlertSendResult.Permanent($"渠道 {task.Channel} 未注册");
        }

        try
        {
            return await notifier.SendAsync(task.Content, task.Recipient, task.IdempotencyKey, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // 停机时保留租约，由后续派发按渠道的幂等能力处理。
            throw;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "通知渠道 {Channel} 异常(任务 {TaskId})", task.Channel, task.Id);
            return AlertSendResult.Unknown("通知渠道异常，无法确认发送结果");
        }
    }

    private async Task<bool> SettleAsync(
        ClaimedTask task, string token, AlertSendResult result, AlertNotifyOptions opt, CancellationToken ct)
    {
        var now = Infrastructure.BeijingClock.Now;
        var (state, error) = result.Outcome switch
        {
            AlertSendOutcome.Sent => (AlertNotificationTaskState.Sent, (string?)null),
            AlertSendOutcome.Retryable when task.Attempts < opt.MaxAttempts =>
                (AlertNotificationTaskState.RetryableFailure, result.Error ?? "发送失败"),
            AlertSendOutcome.Retryable =>
                (AlertNotificationTaskState.PermanentFailure, $"重试耗尽({task.Attempts} 次):{result.Error ?? "发送失败"}"),
            AlertSendOutcome.Permanent => (AlertNotificationTaskState.PermanentFailure, result.Error ?? "永久失败"),
            _ => (AlertNotificationTaskState.Unknown, result.Error ?? "结果未知"),
        };
        var backoff = Math.Min(
            opt.InitialBackoffSeconds * Math.Pow(opt.BackoffMultiplier, task.Attempts - 1), opt.MaxBackoffSeconds);
        var nextAttemptAt = now.AddSeconds(backoff);

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        // 同一事件的多个收件人可由不同实例发送。串行回写同一事件，避免旧的 Pending 覆盖最终状态。
        var occurredAt = new NpgsqlParameter("event_occurred_at", NpgsqlDbType.Timestamp) { Value = task.EventOccurredAt };
        await db.Database.ExecuteSqlAsync($"""
            SELECT id FROM alert_events
            WHERE id = {task.EventId} AND occurred_at = {occurredAt}
            FOR UPDATE
            """, ct);

        var updated = await db.AlertNotificationTasks
            .Where(t => t.Id == task.Id && t.LeaseToken == token)
            .ExecuteUpdateAsync(s => s
                .SetProperty(t => t.State, state)
                .SetProperty(t => t.LastError, error)
                .SetProperty(t => t.NextAttemptAt, t => state == AlertNotificationTaskState.RetryableFailure
                    ? nextAttemptAt : t.NextAttemptAt)
                .SetProperty(t => t.LeaseUntil, (DateTime?)null)
                .SetProperty(t => t.LeaseToken, (string?)null)
                .SetProperty(t => t.UpdateTime, now), ct);
        if (updated == 0)
        {
            return false;
        }

        await RollUpEventStateAsync(task.EventId, task.EventOccurredAt, now, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    /// <summary>在任务回写事务中汇总事件状态，保持原有前端枚举契约。</summary>
    private async Task RollUpEventStateAsync(long eventId, DateTime occurredAt, DateTime now, CancellationToken ct)
    {
        var tasks = await db.AlertNotificationTasks.AsNoTracking()
            .Where(t => t.EventId == eventId && t.EventOccurredAt == occurredAt)
            .OrderBy(t => t.Id)
            .Select(t => new { t.State, t.LastError })
            .ToListAsync(ct);
        var state = tasks.All(t => t.State == AlertNotificationTaskState.Sent)
            ? AlertNotifyState.Sent
            : tasks.Any(t => t.State is AlertNotificationTaskState.Pending
                or AlertNotificationTaskState.Claimed or AlertNotificationTaskState.RetryableFailure)
                ? AlertNotifyState.Pending
                : AlertNotifyState.Failed;
        var error = state == AlertNotifyState.Failed
            ? string.Join("; ", tasks.Where(t => t.LastError != null).Select(t => t.LastError))
            : null;

        // 谓词携带分区键 OccurredAt，触发分区裁剪。
        await db.AlertEvents
            .Where(e => e.Id == eventId && e.OccurredAt == occurredAt)
            .ExecuteUpdateAsync(s => s
                .SetProperty(e => e.NotifyState, state)
                .SetProperty(e => e.NotifyError, error)
                .SetProperty(e => e.NotifiedAt, state == AlertNotifyState.Sent ? now : (DateTime?)null), ct);
    }

    private sealed record ClaimedTask(
        long Id, long EventId, DateTime EventOccurredAt, string Channel, string Recipient,
        string Content, string IdempotencyKey, int Attempts, bool SuppressResend);

    /// <summary>稳定幂等标识:由 (事件, 渠道, 收件人) 确定性派生,重发时保持不变。</summary>
    private static string BuildIdempotencyKey(long eventId, string channel, string recipient)
    {
        var raw = $"{eventId}|{channel}|{recipient}";
        var hash = System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(raw));
        return Convert.ToHexString(hash)[..32].ToLowerInvariant();
    }
}
