using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Features.Alerts;
using XsBigData.Api.Infrastructure.Alerting;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 传感器阈值告警评估服务直测(覆盖率批次 S3):阈值判定/静默期去重/参与条件/回看窗口/
/// 通知任务落库与派发终态。服务为普通类,直接以共享库 DbContext + 桩通知渠道构造,
/// 库内断言评估判定结果(落库事件的存在性与形状),不断言推送调用次数。
/// 评估走进程内静态门 + 库 advisory lock,集合内串行执行,互不并发。
/// 审查修复 2026-12-10 P2-1:通知改为"评估落任务 → 派发服务原子领取发送",
/// 故通知相关断言从"评估后事件终态"改为"任务终态 + 派发后事件聚合态"。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class AlertEvaluationServiceTests(ServerFixture fixture)
{
    private Task<SessionClient> AdminAsync() => fixture.AdminAsync();

    [Fact]
    public async Task 告警后台任务已启动且评估服务按作用域解析()
    {
        var services = fixture.Factory.Services;
        var background = Assert.Single(services.GetServices<IHostedService>().OfType<AlertEvaluationBackgroundService>());
        var execution = background.ExecuteTask;
        Assert.NotNull(execution);
        Assert.False(execution.IsCompleted);

        // 通知派发后台服务同在(审查修复 2026-12-10 P2-1)
        Assert.Single(services.GetServices<IHostedService>().OfType<AlertNotificationBackgroundService>());

        await using var firstScope = services.CreateAsyncScope();
        await using var secondScope = services.CreateAsyncScope();
        var first = firstScope.ServiceProvider.GetRequiredService<AlertEvaluationService>();
        Assert.Same(first, firstScope.ServiceProvider.GetRequiredService<AlertEvaluationService>());
        Assert.NotSame(first, secondScope.ServiceProvider.GetRequiredService<AlertEvaluationService>());
        Assert.Single(firstScope.ServiceProvider.GetServices<IAlertNotifier>().OfType<SmsHttpNotifier>());
    }

    /// <summary>评估服务 + 派发服务:窗口/静默期由用例指定,通知渠道由用例给桩。</summary>
    private (AlertEvaluationService Evaluator, AlertNotificationDispatcher Dispatcher) NewServices(
        XsBigDataDbContext db, IHubContext<AlertHub> hub,
        int recentWindowMinutes = 60, int quietPeriodMinutes = 60,
        params IAlertNotifier[] notifiers)
    {
        var notifyOptions = Options.Create(new AlertNotifyOptions
        {
            MaxAttempts = 3,
            InitialBackoffSeconds = 1,
            BackoffMultiplier = 1,
            MaxBackoffSeconds = 1,
            LeaseSeconds = 60,
            BatchSize = 50,
        });
        var dispatcher = new AlertNotificationDispatcher(
            db, notifiers, notifyOptions, NullLogger<AlertNotificationDispatcher>.Instance);
        var evaluator = new AlertEvaluationService(
            db, dispatcher, hub,
            Options.Create(new AlertingOptions
            {
                RecentWindowMinutes = recentWindowMinutes,
                QuietPeriodMinutes = quietPeriodMinutes,
            }),
            NullLogger<AlertEvaluationService>.Instance);
        return (evaluator, dispatcher);
    }

    /// <summary>直插参与评估的传感底料,返回传感 Id。</summary>
    private static async Task<int> SeedSensorAsync(
        XsBigDataDbContext db, string marker,
        double? upLimit = null, double? downLimit = null,
        bool alertEnabled = true, bool state = true)
    {
        var now = Infrastructure.BeijingClock.Now;
        var model = new DeviceModel
        {
            Name = $"评估型号-{marker}", Category = DeviceCategory.Sensor, DataUnit = "1", CreateTime = now,
        };
        var baseRow = new global::XsBigData.Api.Domain.Archive.Base { Name = $"评估基地-{marker}", CreateTime = now };
        var comm = new CommDevice
        {
            Code = $"EA-{marker}", Name = $"评估节点-{marker}", Model = model,
            Base = baseRow, CreateTime = now,
        };
        var sensor = new Sensor
        {
            Code = $"EA-{marker}", Name = $"评估传感-{marker}", Model = model, CommDevice = comm,
            OnlineState = DeviceOnlineState.Online, UpLimit = upLimit, DownLimit = downLimit,
            AlertEnabled = alertEnabled, State = state, CreateTime = now,
        };
        db.AddRange(model, baseRow, comm, sensor);
        await db.SaveChangesAsync();
        return sensor.Id;
    }

    private static async Task AddReadingAsync(XsBigDataDbContext db, int sensorId, double value, DateTime? recordedAt = null)
    {
        db.SensorReadings.Add(new SensorReading
        {
            SensorId = sensorId, RecordedAt = recordedAt ?? Infrastructure.BeijingClock.Now.AddMinutes(-5), Value = value,
        });
        await db.SaveChangesAsync();
    }

    /// <summary>某传感器的阈值告警事件列表(按 OccurredAt 倒序)。</summary>
    private static async Task<List<AlertEvent>> EventsOfAsync(XsBigDataDbContext db, int sensorId) =>
        await db.AlertEvents.AsNoTracking()
            .Where(e => e.TargetType == AlertTargetType.Sensor && e.TargetId == sensorId)
            .OrderByDescending(e => e.OccurredAt)
            .ToListAsync();

    /// <summary>某事件的全部通知任务。</summary>
    private static async Task<List<AlertNotificationTask>> TasksOfAsync(XsBigDataDbContext db, long eventId) =>
        await db.AlertNotificationTasks.AsNoTracking()
            .Where(t => t.EventId == eventId)
            .OrderBy(t => t.Recipient)
            .ToListAsync();

    [Fact]
    public async Task 超上限_产生OverUpper事件并带阈值与文案()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var (svc, _) = NewServices(db, hub);

        // 评估是全局动作(同库其他用例的参与传感也会计入),只下界断言;本传感的判定单独核对
        var created = await svc.EvaluateAsync(CancellationToken.None);

        Assert.True(created >= 1);
        var events = await EventsOfAsync(db, sensorId);
        var evt = Assert.Single(events);
        Assert.Equal(AlertType.OverUpper, evt.AlertType);
        Assert.Equal(10, evt.Threshold);
        Assert.Equal(15, evt.Value);
        Assert.Contains("超过上限", evt.Content);
        // 无通知渠道(桩未给):无收件人 → 事件直接记 Skipped,不落任务
        Assert.Equal(AlertNotifyState.Skipped, evt.NotifyState);
        Assert.Empty(await TasksOfAsync(db, evt.Id));
    }

    [Fact]
    public async Task 压线读数_严格不等不告警()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10, downLimit: 2);
        await AddReadingAsync(db, sensorId, 10); // == 上限
        var (svc, _) = NewServices(db, hub);

        var created = await svc.EvaluateAsync(CancellationToken.None);

        Assert.Equal(0, created);
        Assert.Empty(await EventsOfAsync(db, sensorId));
    }

    [Fact]
    public async Task 低于下限_产生BelowLower事件()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, downLimit: 5);
        await AddReadingAsync(db, sensorId, 1);
        var (svc, _) = NewServices(db, hub);

        Assert.True(await svc.EvaluateAsync(CancellationToken.None) >= 1);

        var evt = Assert.Single(await EventsOfAsync(db, sensorId));
        Assert.Equal(AlertType.BelowLower, evt.AlertType);
        Assert.Equal(5, evt.Threshold);
        Assert.Contains("低于下限", evt.Content);
    }

    [Fact]
    public async Task 静默期内持续超限_去重只报一次()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var (svc, _) = NewServices(db, hub, quietPeriodMinutes: 60);

        Assert.Equal(1, await svc.EvaluateAsync(CancellationToken.None));
        // 同读数再评估:静默期内同传感同类型被抑制
        Assert.Equal(0, await svc.EvaluateAsync(CancellationToken.None));
        var evt = Assert.Single(await EventsOfAsync(db, sensorId));
        Assert.Equal(AlertType.OverUpper, evt.AlertType);
    }

    [Fact]
    public async Task 静默期归零_持续超限按周期重复提醒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var (svc, _) = NewServices(db, hub, quietPeriodMinutes: 0);

        // 静默期归零:每轮评估都对本传感重新告警(精确断言落在本传感的事件数上)
        await svc.EvaluateAsync(CancellationToken.None);
        await svc.EvaluateAsync(CancellationToken.None);

        Assert.Equal(2, (await EventsOfAsync(db, sensorId)).Count);
    }

    [Fact]
    public async Task 非参与传感_不产生告警()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var disabled = await SeedSensorAsync(db, $"off-{marker}", upLimit: 10, alertEnabled: false);
        var stopped = await SeedSensorAsync(db, $"stop-{marker}", upLimit: 10, state: false);
        var noThreshold = await SeedSensorAsync(db, $"nth-{marker}");
        foreach (var id in new[] { disabled, stopped, noThreshold })
        {
            await AddReadingAsync(db, id, 99);
        }

        var (svc, _) = NewServices(db, hub);

        // 三台都超限但都不参与评估:新增事件数应为 0
        Assert.Equal(0, await svc.EvaluateAsync(CancellationToken.None));
        Assert.Empty(await EventsOfAsync(db, disabled));
        Assert.Empty(await EventsOfAsync(db, stopped));
        Assert.Empty(await EventsOfAsync(db, noThreshold));
    }

    [Fact]
    public async Task 回看窗口外的旧读数_不评估()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 99, Infrastructure.BeijingClock.Now.AddHours(-3));
        var (svc, _) = NewServices(db, hub, recentWindowMinutes: 60);

        Assert.Equal(0, await svc.EvaluateAsync(CancellationToken.None));
        Assert.Empty(await EventsOfAsync(db, sensorId));
    }

    [Fact]
    public async Task 新事件_按收件人落任务_派发成功后事件记Sent()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var (svc, dispatcher) = NewServices(
            db, hub, notifiers: new StubNotifier(_ => AlertSendResult.Sent(), "13800000001", "13800000002"));

        Assert.True(await svc.EvaluateAsync(CancellationToken.None) >= 1);

        var evt = Assert.Single(await EventsOfAsync(db, sensorId));
        // 评估只落任务,不发送:事件此刻仍是 Pending
        Assert.Equal(AlertNotifyState.Pending, evt.NotifyState);
        var tasks = await TasksOfAsync(db, evt.Id);
        Assert.Equal(2, tasks.Count);
        Assert.All(tasks, t =>
        {
            Assert.Equal(AlertNotificationTaskState.Pending, t.State);
            Assert.Equal(0, t.Attempts);
            Assert.Equal("stub", t.Channel);
        });
        // 幂等标识稳定且互异(按收件人派生)
        Assert.Equal(2, tasks.Select(t => t.IdempotencyKey).Distinct().Count());

        // 派发一轮:两个任务都被领取并发送成功
        Assert.Equal(2, await dispatcher.DispatchOnceAsync(CancellationToken.None));

        var after = await db.AlertEvents.AsNoTracking().SingleAsync(e => e.Id == evt.Id);
        Assert.Equal(AlertNotifyState.Sent, after.NotifyState);
        Assert.NotNull(after.NotifiedAt);
        Assert.All(await TasksOfAsync(db, evt.Id),
            t => Assert.Equal(AlertNotificationTaskState.Sent, t.State));
    }

    /// <summary>
    /// 失败可重试且有上限(审查修复 2026-12-10 P2-1):原实现短信失败写 Failed 后补发轮次
    /// 不再选中(漏发);现按可重试/永久/未知三分类落终态,可重试失败会重排,达上限转永久失败。
    /// </summary>
    [Fact]
    public async Task 可重试失败_重排后重试_达上限转永久失败()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var notifier = new StubNotifier(_ => AlertSendResult.Retryable("网关 503"), "13800000003");
        var (svc, dispatcher) = NewServices(db, hub, notifiers: notifier);

        Assert.True(await svc.EvaluateAsync(CancellationToken.None) >= 1);
        var evt = Assert.Single(await EventsOfAsync(db, sensorId));

        // 首次派发失败 → 可重试,任务重排(退避 1 秒,测试里立即到期)
        Assert.Equal(0, await dispatcher.DispatchOnceAsync(CancellationToken.None));
        var task = Assert.Single(await TasksOfAsync(db, evt.Id));
        Assert.Equal(AlertNotificationTaskState.RetryableFailure, task.State);
        Assert.Equal(1, task.Attempts);
        Assert.Contains("网关 503", task.LastError);
        // 事件级聚合:仍有在途任务 → Pending(不是终态 Failed)
        Assert.Equal(AlertNotifyState.Pending,
            (await db.AlertEvents.AsNoTracking().SingleAsync(e => e.Id == evt.Id)).NotifyState);

        // 重试耗尽(MaxAttempts=3):第 3 次领取后转永久失败,不再重发
        await Task.Delay(1200);
        Assert.Equal(0, await dispatcher.DispatchOnceAsync(CancellationToken.None));
        await Task.Delay(1200);
        Assert.Equal(0, await dispatcher.DispatchOnceAsync(CancellationToken.None));

        var final = Assert.Single(await TasksOfAsync(db, evt.Id));
        Assert.Equal(AlertNotificationTaskState.PermanentFailure, final.State);
        Assert.Equal(3, final.Attempts);
        Assert.Contains("重试耗尽", final.LastError);

        var finalEvent = await db.AlertEvents.AsNoTracking().SingleAsync(e => e.Id == evt.Id);
        Assert.Equal(AlertNotifyState.Failed, finalEvent.NotifyState);

        // 永久失败后不再被领取
        Assert.Equal(0, await dispatcher.DispatchOnceAsync(CancellationToken.None));
        Assert.Equal(3, notifier.CallCount);
    }

    /// <summary>
    /// 结果未知不自动重发(审查修复 2026-12-10 P2-1):网关已受理但本地未确认时,
    /// 盲目重发即重复短信。任务落 Unknown 终态,后续派发轮次不再选中。
    /// </summary>
    [Fact]
    public async Task 结果未知_不自动重发()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var notifier = new StubNotifier(_ => AlertSendResult.Unknown("请求超时,网关可能已受理"), "13800000004");
        var (svc, dispatcher) = NewServices(db, hub, notifiers: notifier);

        Assert.True(await svc.EvaluateAsync(CancellationToken.None) >= 1);
        var evt = Assert.Single(await EventsOfAsync(db, sensorId));

        Assert.Equal(0, await dispatcher.DispatchOnceAsync(CancellationToken.None));
        var task = Assert.Single(await TasksOfAsync(db, evt.Id));
        Assert.Equal(AlertNotificationTaskState.Unknown, task.State);

        // 后续轮次不再选中:只发过一次
        Assert.Equal(0, await dispatcher.DispatchOnceAsync(CancellationToken.None));
        Assert.Equal(1, notifier.CallCount);

        var finalEvent = await db.AlertEvents.AsNoTracking().SingleAsync(e => e.Id == evt.Id);
        Assert.Equal(AlertNotifyState.Failed, finalEvent.NotifyState);
        Assert.Contains("网关可能已受理", finalEvent.NotifyError);
    }

    [Fact]
    public async Task 通知任务保存失败_告警事件一起回滚()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, ScreenSeedHelpers.NewMarker(), upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var duplicate = new StubNotifier(_ => AlertSendResult.Sent(), "13800000005", "13800000005");
        var (svc, _) = NewServices(db, hub, notifiers: duplicate);

        await Assert.ThrowsAsync<DbUpdateException>(() => svc.EvaluateAsync(ct));
        Assert.Empty(await EventsOfAsync(db, sensorId));
        // 避免本用例的读数参与后续评估。
        await db.Sensors.Where(sensor => sensor.Id == sensorId)
            .ExecuteUpdateAsync(s => s.SetProperty(sensor => sensor.AlertEnabled, false), ct);
    }

    [Fact]
    public async Task 并行派发_每次只领取一条且事件最终确认()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var firstScope = fixture.Factory.Services.CreateAsyncScope();
        await using var secondScope = fixture.Factory.Services.CreateAsyncScope();
        var firstDb = firstScope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var secondDb = secondScope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = firstScope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(firstDb, ScreenSeedHelpers.NewMarker(), upLimit: 10);
        await AddReadingAsync(firstDb, sensorId, 15);

        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var slowNotifier = new StubNotifier(_ => AlertSendResult.Sent(), "13800000006", "13800000007")
        {
            BeforeSendAsync = async token =>
            {
                entered.TrySetResult();
                await release.Task.WaitAsync(token);
            },
        };
        var (svc, first) = NewServices(firstDb, hub, notifiers: slowNotifier);
        var (_, second) = NewServices(secondDb, hub, notifiers: new StubNotifier(_ => AlertSendResult.Sent()));
        Assert.True(await svc.EvaluateAsync(ct) >= 1);
        var evt = Assert.Single(await EventsOfAsync(firstDb, sensorId));

        var firstDispatch = first.DispatchOnceAsync(ct);
        try
        {
            await entered.Task.WaitAsync(TimeSpan.FromSeconds(10), ct);
            Assert.Equal(1, await second.DispatchOnceAsync(ct));
            Assert.Equal(AlertNotifyState.Pending, Assert.Single(await EventsOfAsync(secondDb, sensorId)).NotifyState);
        }
        finally
        {
            release.TrySetResult();
            await firstDispatch;
        }

        Assert.Equal(1, await firstDispatch);
        Assert.Equal(AlertNotifyState.Sent, Assert.Single(await EventsOfAsync(firstDb, sensorId)).NotifyState);
    }

    [Theory]
    [InlineData(true, 1, true)]
    [InlineData(false, 1, false)]
    [InlineData(true, 3, false)]
    public async Task 租约过期_仅幂等渠道在尝试预算内补发(bool idempotent, int attempts, bool canResend)
    {
        var ct = TestContext.Current.CancellationToken;
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var notifier = new StubNotifier(_ => AlertSendResult.Sent(), "13800000005") { SupportsIdempotency = idempotent };
        var (svc, dispatcher) = NewServices(db, hub, notifiers: notifier);

        Assert.True(await svc.EvaluateAsync(ct) >= 1);
        var evt = Assert.Single(await EventsOfAsync(db, sensorId));

        // 模拟"领取后崩溃":直接把任务置为 Claimed 且租约已过期
        await db.AlertNotificationTasks
            .Where(t => t.EventId == evt.Id)
            .ExecuteUpdateAsync(s => s
                .SetProperty(t => t.State, AlertNotificationTaskState.Claimed)
                .SetProperty(t => t.Attempts, attempts)
                .SetProperty(t => t.LeaseUntil, Infrastructure.BeijingClock.Now.AddMinutes(-5))
                .SetProperty(t => t.LeaseToken, "崩溃的发送方"), ct);

        Assert.Equal(canResend ? 1 : 0, await dispatcher.DispatchOnceAsync(ct));
        var task = Assert.Single(await TasksOfAsync(db, evt.Id));
        Assert.Equal(canResend ? AlertNotificationTaskState.Sent : AlertNotificationTaskState.Unknown, task.State);
        Assert.Equal(attempts + (canResend ? 1 : 0), task.Attempts);
        Assert.Equal(canResend ? 1 : 0, notifier.CallCount);
        Assert.Null(task.LeaseToken);
        Assert.Equal(canResend ? AlertNotifyState.Sent : AlertNotifyState.Failed,
            Assert.Single(await EventsOfAsync(db, sensorId)).NotifyState);
    }

    [Fact]
    public async Task 评估进行中_数据库锁占用返回负一()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var (svc, _) = NewServices(db, hub);
        // 独立连接持锁:advisory lock 按会话可重入,同一连接上先锁再评估会恒成功、钉不住
        await using var locker = new Npgsql.NpgsqlConnection(fixture.ConnectionString);
        await locker.OpenAsync();
        await using var lockCmd = locker.CreateCommand();
        lockCmd.CommandText = "SELECT pg_try_advisory_lock(7813442, 1)";
        Assert.True((bool)(await lockCmd.ExecuteScalarAsync())!, "测试前置:占用评估 advisory lock 失败(有并发评估在跑)");
        try
        {
            Assert.Equal(-1, await svc.EvaluateAsync(CancellationToken.None));
        }
        finally
        {
            await using var unlockCmd = locker.CreateCommand();
            unlockCmd.CommandText = "SELECT pg_advisory_unlock(7813442, 1)";
            await unlockCmd.ExecuteScalarAsync();
        }
    }

    /// <summary>通知渠道桩:按收件人单发,记录调用次数(审查修复 2026-12-10 P2-1 的新接口形态)。</summary>
    private sealed class StubNotifier(Func<string, AlertSendResult> respond, params string[] recipients)
        : IAlertNotifier
    {
        private int callCount;

        public string Channel => "stub";

        public IReadOnlyList<string> Recipients { get; } = recipients;

        public int CallCount => callCount;

        public bool SupportsIdempotency { get; init; }

        public Func<CancellationToken, Task>? BeforeSendAsync { get; init; }

        public async Task<AlertSendResult> SendAsync(
            string content, string recipient, string idempotencyKey, CancellationToken ct)
        {
            Interlocked.Increment(ref callCount);
            if (BeforeSendAsync is not null)
            {
                await BeforeSendAsync(ct);
            }

            return respond(content);
        }
    }
}
