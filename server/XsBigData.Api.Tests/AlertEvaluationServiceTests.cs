using System.Text.Json;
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
/// 通知回写与补发兜底。服务为普通类,直接以共享库 DbContext + 桩通知渠道构造,
/// 库内断言评估判定结果(落库事件的存在性与形状),不断言推送调用次数。
/// 评估走进程内静态门 + 库 advisory lock,集合内串行执行,互不并发。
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

        await using var firstScope = services.CreateAsyncScope();
        await using var secondScope = services.CreateAsyncScope();
        var first = firstScope.ServiceProvider.GetRequiredService<AlertEvaluationService>();
        Assert.Same(first, firstScope.ServiceProvider.GetRequiredService<AlertEvaluationService>());
        Assert.NotSame(first, secondScope.ServiceProvider.GetRequiredService<AlertEvaluationService>());
        Assert.Single(firstScope.ServiceProvider.GetServices<IAlertNotifier>().OfType<SmsHttpNotifier>());
    }

    /// <summary>评估服务 + 参数:窗口/静默期由用例指定,通知渠道由用例给桩。</summary>
    private AlertEvaluationService NewService(
        XsBigDataDbContext db, IHubContext<AlertHub> hub,
        int recentWindowMinutes = 60, int quietPeriodMinutes = 60,
        params IAlertNotifier[] notifiers) =>
        new(db, notifiers, hub,
            Options.Create(new AlertingOptions
            {
                RecentWindowMinutes = recentWindowMinutes,
                QuietPeriodMinutes = quietPeriodMinutes,
            }),
            NullLogger<AlertEvaluationService>.Instance);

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

    [Fact]
    public async Task 超上限_产生OverUpper事件并带阈值与文案()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var svc = NewService(db, hub);

        // 评估是全局动作(同库其他用例的参与传感也会计入),只下界断言;本传感的判定单独核对
        var created = await svc.EvaluateAsync(CancellationToken.None);

        Assert.True(created >= 1);
        var events = await EventsOfAsync(db, sensorId);
        var evt = Assert.Single(events);
        Assert.Equal(AlertType.OverUpper, evt.AlertType);
        Assert.Equal(10, evt.Threshold);
        Assert.Equal(15, evt.Value);
        Assert.Contains("超过上限", evt.Content);
        Assert.Equal(AlertNotifyState.Pending, evt.NotifyState); // 无通知渠道:保持 Pending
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
        var svc = NewService(db, hub);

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
        var svc = NewService(db, hub);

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
        var svc = NewService(db, hub, quietPeriodMinutes: 60);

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
        var svc = NewService(db, hub, quietPeriodMinutes: 0);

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

        var svc = NewService(db, hub);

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
        var svc = NewService(db, hub, recentWindowMinutes: 60);

        Assert.Equal(0, await svc.EvaluateAsync(CancellationToken.None));
        Assert.Empty(await EventsOfAsync(db, sensorId));
    }

    [Fact]
    public async Task 新事件通知_渠道回执Sent_库内终态回写()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var svc = NewService(db, hub, notifiers: new StubNotifier(_ => AlertSendResult.Sent()));

        Assert.True(await svc.EvaluateAsync(CancellationToken.None) >= 1);

        var evt = Assert.Single(await EventsOfAsync(db, sensorId));
        Assert.Equal(AlertNotifyState.Sent, evt.NotifyState);
        Assert.NotNull(evt.NotifiedAt);
    }

    [Fact]
    public async Task 滞留Pending的历史事件_评估轮顺带补发()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        // 直插一条滞留 Pending 的事件:早于补发宽限(5 分钟)、晚于回放下界(1 天)
        var stale = new AlertEvent
        {
            TargetType = AlertTargetType.Sync, TargetId = 0, TargetName = $"补发-{marker}",
            AlertType = AlertType.OverUpper, Content = $"[补发-{marker}] 滞留事件",
            OccurredAt = Infrastructure.BeijingClock.Now.AddMinutes(-30),
        };
        db.AlertEvents.Add(stale);
        await db.SaveChangesAsync();
        var notifier = new StubNotifier(_ => AlertSendResult.Sent());
        var svc = NewService(db, hub, notifiers: notifier);

        // 无新增事件(无参与传感):补发兜底仍要执行
        Assert.Equal(0, await svc.EvaluateAsync(CancellationToken.None));

        var row = await db.AlertEvents.AsNoTracking().SingleAsync(e => e.Id == stale.Id);
        Assert.Equal(AlertNotifyState.Sent, row.NotifyState);
        Assert.NotNull(row.NotifiedAt);
    }

    [Fact]
    public async Task 渠道抛异常_按Failed落库并带错误()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var sensorId = await SeedSensorAsync(db, marker, upLimit: 10);
        await AddReadingAsync(db, sensorId, 15);
        var svc = NewService(db, hub, notifiers: new StubNotifier(_ =>
            throw new InvalidOperationException("网关连接被重置")));

        Assert.True(await svc.EvaluateAsync(CancellationToken.None) >= 1);

        var evt = Assert.Single(await EventsOfAsync(db, sensorId));
        Assert.Equal(AlertNotifyState.Failed, evt.NotifyState);
        Assert.Contains("网关连接被重置", evt.NotifyError);
    }

    [Fact]
    public async Task 评估进行中_数据库锁占用返回负一()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<AlertHub>>();
        var svc = NewService(db, hub);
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

    /// <summary>通知渠道桩:按内容返回固定回执(记录收到的内容,不参与断言调用次数)。</summary>
    private sealed class StubNotifier(Func<string, AlertSendResult> respond) : IAlertNotifier
    {
        public string Channel => "stub";

        public Task<AlertSendResult> SendAsync(string content, CancellationToken ct) =>
            Task.FromResult(respond(content));
    }
}
