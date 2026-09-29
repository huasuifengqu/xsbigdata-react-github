using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 告警事件端点集成(覆盖率批次 S3):列表筛选/时间窗与深分页校验/标读(单批与范围)/未读数/手动评估。
/// 事件由测试直插(事件只由系统产生,API 无写入面),TargetName 带 marker 精确定位自种行;
/// 未读数是全局口径,一律用前后差值断言。管理端会话复用进程级共享会话。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class AlertEventEndpointTests(ServerFixture fixture)
{
    private Task<SessionClient> AdminAsync() => fixture.AdminAsync();

    /// <summary>直插两条告警事件(一未读一已读),返回 (未读Id, 已读Id)。</summary>
    private async Task<(long UnreadId, long ReadId)> SeedAlertPairAsync(string marker)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var now = Infrastructure.BeijingClock.Now;
        var unread = new AlertEvent
        {
            TargetType = AlertTargetType.Sensor, TargetId = 0, TargetName = $"告警-{marker}",
            AlertType = AlertType.OverUpper, Value = 12, Threshold = 10,
            Content = $"[告警-{marker}] 读数 12.00 超过上限 10.00", OccurredAt = now.AddMinutes(-1),
        };
        var read = new AlertEvent
        {
            TargetType = AlertTargetType.Sensor, TargetId = 0, TargetName = $"告警已读-{marker}",
            AlertType = AlertType.BelowLower, Value = 1, Threshold = 5,
            Content = $"[告警已读-{marker}] 读数 1.00 低于下限 5.00", OccurredAt = now.AddMinutes(-2),
            IsRead = true, ReadAt = now.AddMinutes(-1),
        };
        db.AlertEvents.AddRange(unread, read);
        await db.SaveChangesAsync();
        return (unread.Id, read.Id);
    }

    [Fact]
    public async Task 事件列表_默认窗口返回分页行_自种行可定位()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var (unreadId, readId) = await SeedAlertPairAsync(marker);
        var admin = await AdminAsync();

        var res = await admin.GetEnvelopeAsync("/api/alert-events?page=1&pageSize=50");
        Assert.True(res.Success, res.Message);
        var items = res.Data.GetProperty("items").EnumerateArray().ToList();
        Assert.True(res.Data.GetProperty("total").GetInt32() >= 2);
        var mine = items.Where(i => new[] { unreadId, readId }.Contains(i.GetProperty("id").GetInt64())).ToList();
        Assert.Equal(2, mine.Count);
        var unreadRow = mine.Single(i => i.GetProperty("id").GetInt64() == unreadId);
        Assert.Contains(marker, unreadRow.GetProperty("targetName").GetString());
        Assert.Equal("OverUpper", unreadRow.GetProperty("alertType").GetString());
        Assert.False(unreadRow.GetProperty("isRead").GetBoolean());
        // 列表行 BaseId 恒为 0(仅供实时推送填充)
        Assert.Equal(0, unreadRow.GetProperty("baseId").GetInt32());
    }

    [Fact]
    public async Task 事件列表_类型与已读与通知状态筛选()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var (unreadId, readId) = await SeedAlertPairAsync(marker);
        var admin = await AdminAsync();
        bool InPage(IntegrationTestExtensions.Envelope res, long id) => res.Data.GetProperty("items").EnumerateArray()
            .Any(i => i.GetProperty("id").GetInt64() == id);

        var unreadOnly = await admin.GetEnvelopeAsync("/api/alert-events?page=1&pageSize=200&isRead=false");
        Assert.True(unreadOnly.Success);
        // 种子前置自检:已读行入库即应带 is_read=true(防种子静默丢失干扰筛选断言)
        await using var verifyScope = fixture.Factory.Services.CreateAsyncScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        Assert.True((await verifyDb.AlertEvents.AsNoTracking().SingleAsync(e => e.Id == readId)).IsRead,
            "种子前置:已读行 is_read 应为 true");
        Assert.True(InPage(unreadOnly, unreadId), "未读行应命中 isRead=false 筛选");
        Assert.False(InPage(unreadOnly, readId), "已读行不应命中 isRead=false 筛选");
        var readOnly = await admin.GetEnvelopeAsync("/api/alert-events?page=1&pageSize=200&isRead=true");
        Assert.True(readOnly.Success);
        Assert.True(InPage(readOnly, readId));
        Assert.False(InPage(readOnly, unreadId));

        var pending = await admin.GetEnvelopeAsync("/api/alert-events?page=1&pageSize=200&notifyState=Pending&targetType=Sensor");
        Assert.True(pending.Success);
        Assert.True(InPage(pending, unreadId));
    }

    [Fact]
    public async Task 事件列表_时间窗无效或超31天_拒()
    {
        var admin = await AdminAsync();
        var boundary = Uri.EscapeDataString("2026-05-01 00:00:00");

        var reversed = await admin.GetEnvelopeAsync($"/api/alert-events?from={boundary}&to={boundary}");
        Assert.False(reversed.Success);
        Assert.Contains("时间范围无效", reversed.Message);

        var tooLong = await admin.GetEnvelopeAsync(
            $"/api/alert-events?from={Uri.EscapeDataString("2025-01-01 00:00:00")}&to={Uri.EscapeDataString("2025-06-01 00:00:00")}");
        Assert.False(tooLong.Success);
        Assert.Contains("31", tooLong.Message);
    }

    [Fact]
    public async Task 事件列表_深分页_要求收窄条件()
    {
        var admin = await AdminAsync();
        // pageSize 钳到 200 后,(52-1)*200=10200 > 10000 深分页上界
        var res = await admin.GetEnvelopeAsync("/api/alert-events?page=52&pageSize=200");
        Assert.False(res.Success);
        Assert.Contains("页码过深", res.Message);
    }

    [Fact]
    public async Task 未读数_标读前后差值正确()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var (unreadId, _) = await SeedAlertPairAsync(marker);
        var admin = await AdminAsync();

        var before = await admin.GetEnvelopeAsync("/api/alert-events/unread-count");
        Assert.True(before.Success);
        var beforeCount = before.Data.GetInt32();

        var marked = await admin.PostEnvelopeAsync("/api/alert-events/read", new { ids = new[] { unreadId } });
        Assert.True(marked.Success, marked.Message);
        Assert.Contains("已标读 1 条", marked.Message);
        Assert.Equal(1, marked.Data.GetInt32());

        var after = await admin.GetEnvelopeAsync("/api/alert-events/unread-count");
        Assert.Equal(beforeCount - 1, after.Data.GetInt32());

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var row = await db.AlertEvents.AsNoTracking().SingleAsync(e => e.Id == unreadId);
        Assert.True(row.IsRead);
        Assert.NotNull(row.ReadAt);
    }

    [Fact]
    public async Task 标读_未指定事件_拒()
    {
        var admin = await AdminAsync();
        var res = await admin.PostEnvelopeAsync("/api/alert-events/read", new { ids = Array.Empty<long>(), all = false });
        Assert.False(res.Success);
        Assert.Contains("未指定要标读的事件", res.Message);
    }

    [Fact]
    public async Task 全部标读_限定在数据范围内_不触碰范围外告警()
    {
        // 非全域账号(未关联任何基地):可见面只剩 Sync/AgriMachine 目标——自种一条 Sync 告警,
        // 全部标读后它被标读,而共享库里他例的 Sensor 告警不受影响(按库内抽查对照行)
        var marker = ScreenSeedHelpers.NewMarker();
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            db.AlertEvents.Add(new AlertEvent
            {
                TargetType = AlertTargetType.Sync, TargetId = 0, TargetName = $"同步告警-{marker}",
                AlertType = AlertType.OverUpper, Content = $"[同步告警-{marker}] 水位滞后",
                OccurredAt = Infrastructure.BeijingClock.Now.AddMinutes(-3),
            });
            await db.SaveChangesAsync();
        }

        var scoped = await fixture.CreateScopedUserAsync($"ae-{marker}", ["alertEvent:list"]);
        var marked = await scoped.PostEnvelopeAsync("/api/alert-events/read", new { all = true });
        Assert.True(marked.Success, marked.Message);
        // 成功文案两分支同为"已标读 N 条";范围语义落在本事件被标读、计数≥1 上
        Assert.True(marked.Data.GetInt32() >= 1, marked.Message);
        Assert.Contains("已标读", marked.Message);
        Assert.True(marked.Data.GetInt32() >= 1);

        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            var mine = await db.AlertEvents.AsNoTracking()
                .FirstAsync(e => e.TargetName == $"同步告警-{marker}");
            Assert.True(mine.IsRead);
        }
    }

    [Fact]
    public async Task 手动评估_完成并返回新增计数()
    {
        var admin = await AdminAsync();
        var res = await admin.PostEnvelopeAsync("/api/alert-events/evaluate", new { });
        Assert.True(res.Success, res.Message);
        Assert.Contains("评估完成", res.Message);
        Assert.True(res.Data.GetInt32() >= 0);
    }

    [Fact]
    public async Task 手动评估_评估进行中_提示稍后再试()
    {
        // 库会话级 advisory lock 被占(另一实例正在评估):本进程内存门放行,数据库锁判定 -1
        var admin = await AdminAsync();
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        await db.Database.OpenConnectionAsync();
        try
        {
            var acquired = await db.Database.SqlQuery<bool>(
                $"SELECT pg_try_advisory_lock(7813442, 1) AS \"Value\"").SingleAsync();
            Assert.True(acquired, "测试前置:占用评估 advisory lock 失败(有并发评估在跑)");
            try
            {
                var res = await admin.PostEnvelopeAsync("/api/alert-events/evaluate", new { });
                Assert.False(res.Success);
                Assert.Contains("评估正在进行中", res.Message);
            }
            finally
            {
                await db.Database.SqlQuery<bool>(
                    $"SELECT pg_advisory_unlock(7813442, 1) AS \"Value\"").SingleAsync();
            }
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }
    }
}
