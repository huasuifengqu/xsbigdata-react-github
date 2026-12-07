using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure.Data;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 阀门控制端点集成(2026-09-30 覆盖率批次 S1):单阀查询的开关态/在途命令标记/404/409 分支,
/// 命令下发的指令白名单、落库与在途冲突(advisory 锁查重)、并发双发恰一成功,
/// 以及端点层鉴权(无 controller:control 403)与基地数据范围越权同形 404。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class ValveControlEndpointTests(ServerFixture fixture)
{
    [Fact]
    public async Task 阀门查询_开关态行程与在途命令标记()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var idle = await admin.GetEnvelopeAsync($"/api/industry-screen/valve/{ids.ControlOnId}");
        Assert.True(idle.Success, idle.Message);
        Assert.Equal($"控制器开-{marker}", idle.Data.GetProperty("name").GetString());
        Assert.True(idle.Data.GetProperty("onOff").GetBoolean());
        Assert.False(idle.Data.GetProperty("pending").GetBoolean());
        Assert.Equal("开/关/停", idle.Data.GetProperty("travelOperation").GetString());

        // 近 10 分钟内下发且未回读结果的命令 → 在途
        await SeedPendingLogAsync(ids.ControlOffId);
        var pending = await admin.GetEnvelopeAsync($"/api/industry-screen/valve/{ids.ControlOffId}");
        Assert.True(pending.Success, pending.Message);
        Assert.True(pending.Data.GetProperty("pending").GetBoolean());
    }

    [Fact]
    public async Task 阀门查询_禁用或不存在同形404()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var disabled = await ReadAsync(await admin.GetAsync($"/api/industry-screen/valve/{ids.ControlDisabledId}"));
        Assert.Equal(HttpStatusCode.NotFound, disabled.Status);
        Assert.Equal("阀门不存在或已禁用", disabled.Body.Message);

        var missing = await ReadAsync(await admin.GetAsync("/api/industry-screen/valve/999999"));
        Assert.Equal(HttpStatusCode.NotFound, missing.Status);
        Assert.Equal("阀门不存在或已禁用", missing.Body.Message);
    }

    [Fact]
    public async Task 阀门查询_未关联通讯节点409()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var unroutable = await ReadAsync(await admin.GetAsync($"/api/industry-screen/valve/{ids.ControlNoCommId}"));
        Assert.Equal(HttpStatusCode.Conflict, unroutable.Status);
        Assert.Equal("该阀门未关联通讯节点,无法远程控制", unroutable.Body.Message);
    }

    [Fact]
    public async Task 命令下发_合法指令落库并返回命令id()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.PostEnvelopeAsync(
            "/api/industry-screen/valve-command", new { deviceId = ids.ControlOnId, actOrder = "AC-CLOSE" });
        Assert.True(body.Success, body.Message);
        var commandId = body.Data.GetProperty("id").GetInt64();
        Assert.True(commandId > 0);

        // 落库语义:control_logs 新增未回读命令,查询端点随之置在途
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var log = await db.ControlLogs.AsNoTracking().SingleAsync(l => l.Id == commandId);
        Assert.Equal(ids.ControlOnId, log.DeviceId);
        Assert.Equal("AC-CLOSE", log.ActOrder);
        Assert.Null(log.ExecutedAt);

        var valve = await admin.GetEnvelopeAsync($"/api/industry-screen/valve/{ids.ControlOnId}");
        Assert.True(valve.Data.GetProperty("pending").GetBoolean());
    }

    [Fact]
    public async Task 命令下发_非法指令400()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        var body = await ReadAsync(await admin.PostJsonAsync(
            "/api/industry-screen/valve-command", new { deviceId = ids.ControlOnId, actOrder = "AC-BOOM" }));
        Assert.Equal(HttpStatusCode.BadRequest, body.Status);
        Assert.Equal("非法指令", body.Body.Message);
    }

    [Fact]
    public async Task 命令下发_目标禁用或未路由404()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        foreach (var deviceId in new[] { ids.ControlNoCommId, ids.ControlDisabledId, 999999 })
        {
            var body = await ReadAsync(await admin.PostJsonAsync(
                "/api/industry-screen/valve-command", new { deviceId, actOrder = "AC-OPEN" }));
            Assert.Equal(HttpStatusCode.NotFound, body.Status);
            Assert.Equal("控制器不存在、已禁用或未关联通讯节点", body.Body.Message);
        }
    }

    [Fact]
    public async Task 命令下发_在途命令冲突409()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        await SeedPendingLogAsync(ids.ControlOnId);
        var admin = await fixture.AdminAsync();

        var body = await ReadAsync(await admin.PostJsonAsync(
            "/api/industry-screen/valve-command", new { deviceId = ids.ControlOnId, actOrder = "AC-OPEN" }));
        Assert.Equal(HttpStatusCode.Conflict, body.Status);
        Assert.Equal("已有在途命令执行中,请稍候", body.Body.Message);
    }

    [Fact]
    public async Task 命令下发_并发双发恰一成功()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var admin = await fixture.AdminAsync();

        // advisory 锁串行化后第二发必须撞上在途查重:恰好一单一冲突
        var responses = await Task.WhenAll(
            admin.PostJsonAsync("/api/industry-screen/valve-command", new { deviceId = ids.ControlOnId, actOrder = "AC-OPEN" }),
            admin.PostJsonAsync("/api/industry-screen/valve-command", new { deviceId = ids.ControlOnId, actOrder = "AC-OPEN" }));
        var envelopes = await Task.WhenAll(responses.Select(r => r.ReadEnvelopeAsync()));

        Assert.Single(envelopes, e => e.Success);
        var conflict = envelopes.Single(e => !e.Success);
        Assert.Equal("已有在途命令执行中,请稍候", conflict.Message);
    }

    [Fact]
    public async Task 命令下发_无远程控制权限403()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var noControl = await fixture.CreateScopedUserAsync(marker, ["screen:view"]);

        var forbidden = await noControl.PostJsonAsync(
            "/api/industry-screen/valve-command", new { deviceId = ids.ControlOnId, actOrder = "AC-OPEN" });
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
    }

    [Fact]
    public async Task 超窗未完结命令_转待核对且只占用本设备()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var mine = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        // 11 分钟前受理、仍未完结:超过原十分钟窗口
        var staleId = await SeedPendingLogAsync(mine.ControlOnId, Infrastructure.BeijingClock.Now.AddMinutes(-11));
        var admin = await fixture.AdminAsync();

        var valve = await admin.GetEnvelopeAsync($"/api/industry-screen/valve/{mine.ControlOnId}");
        Assert.True(valve.Success, valve.Message);
        Assert.Equal("unverified", valve.Data.GetProperty("state").GetString());
        Assert.Equal("待核对", valve.Data.GetProperty("stateLabel").GetString());
        Assert.True(valve.Data.GetProperty("pending").GetBoolean());
        Assert.True(valve.Data.GetProperty("overdue").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(valve.Data.GetProperty("holdReason").GetString()));
        Assert.Equal(staleId, valve.Data.GetProperty("activeCommandId").GetInt64());

        // 同设备新命令被拒,消息指向待核对命令
        var blocked = await ReadAsync(await admin.PostJsonAsync(
            "/api/industry-screen/valve-command", new { deviceId = mine.ControlOnId, actOrder = "AC-OPEN" }));
        Assert.Equal(HttpStatusCode.Conflict, blocked.Status);
        Assert.Contains($"命令 {staleId} 待核对", blocked.Body.Message);

        // 其他设备不受影响
        var other = await admin.PostEnvelopeAsync(
            "/api/industry-screen/valve-command", new { deviceId = mine.ControlOffId, actOrder = "AC-OPEN" });
        Assert.True(other.Success, other.Message);
    }

    [Fact]
    public async Task 待核对裁定_留痕并解除设备占用()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var staleId = await SeedPendingLogAsync(ids.ControlOnId, Infrastructure.BeijingClock.Now.AddMinutes(-30));
        var admin = await fixture.AdminAsync();

        // 先触发查询,把超窗命令转为待核对
        await admin.GetEnvelopeAsync($"/api/industry-screen/valve/{ids.ControlOnId}");

        var adjudicated = await admin.PostEnvelopeAsync(
            $"/api/industry-screen/valve-command/{staleId}/adjudicate",
            new { outcome = "success", basis = "现场采集机日志核对为已执行" });
        Assert.True(adjudicated.Success, adjudicated.Message);
        Assert.Equal("closed", adjudicated.Data.GetProperty("state").GetString());

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var log = await db.ControlLogs.AsNoTracking().SingleAsync(l => l.Id == staleId);
        Assert.Equal("1", log.ExecuteResult);
        Assert.NotNull(log.ExecutedAt);
        Assert.Null(log.DispatchHoldReason);
        Assert.NotNull(log.ReconciledBy);
        Assert.Equal("现场采集机日志核对为已执行", log.ReconcileBasis);

        var next = await admin.PostEnvelopeAsync(
            "/api/industry-screen/valve-command", new { deviceId = ids.ControlOnId, actOrder = "AC-OPEN" });
        Assert.True(next.Success, next.Message);

        // 已完结命令再次裁定被拒
        var again = await ReadAsync(await admin.PostJsonAsync(
            $"/api/industry-screen/valve-command/{staleId}/adjudicate",
            new { outcome = "failure", basis = "重复提交" }));
        Assert.Equal(HttpStatusCode.Conflict, again.Status);
    }

    [Fact]
    public async Task 待核对命令并发裁定只落一个结论和一条审计()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var commandId = await SeedPendingLogAsync(ids.ControlOnId, Infrastructure.BeijingClock.Now.AddMinutes(-30));
        var firstAdmin = await fixture.AdminClientAsync();
        var secondAdmin = await fixture.AdminClientAsync();
        var path = $"/api/industry-screen/valve-command/{commandId}/adjudicate";

        using var early = await firstAdmin.PostJsonAsync(path, new { outcome = "success", basis = "仍在等待派发" });
        Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        await firstAdmin.GetEnvelopeAsync($"/api/industry-screen/valve/{ids.ControlOnId}");
        var responses = await Task.WhenAll(
            firstAdmin.PostJsonAsync(path, new { outcome = "success", basis = "并发裁定成功" }),
            secondAdmin.PostJsonAsync(path, new { outcome = "failure", basis = "并发裁定失败" }));
        using var first = responses[0];
        using var second = responses[1];
        Assert.Equal(new[] { HttpStatusCode.OK, HttpStatusCode.Conflict },
            new[] { first.StatusCode, second.StatusCode }.Order());

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var ct = TestContext.Current.CancellationToken;
        var row = await db.ControlLogs.AsNoTracking().SingleAsync(l => l.Id == commandId, ct);
        Assert.Equal(first.IsSuccessStatusCode ? "1" : "7", row.ExecuteResult);
        Assert.Equal(1, await db.AuditLogs.CountAsync(a => a.Content.StartsWith($"裁定命令 {commandId}（"), ct));
    }

    [Fact]
    public async Task 裁定_缺少依据400()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var staleId = await SeedPendingLogAsync(ids.ControlOnId, Infrastructure.BeijingClock.Now.AddMinutes(-30));
        var admin = await fixture.AdminAsync();

        foreach (var body in new[]
                 {
                     new { outcome = "success", basis = "  " },
                     new { outcome = "maybe", basis = "现场确认" },
                 })
        {
            var rejected = await ReadAsync(await admin.PostJsonAsync(
                $"/api/industry-screen/valve-command/{staleId}/adjudicate", body));
            Assert.Equal(HttpStatusCode.BadRequest, rejected.Status);
        }
    }

    [Fact]
    public async Task 数据库唯一索引_拒绝同设备第二条活动命令()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        await SeedPendingLogAsync(ids.ControlOnId, Infrastructure.BeijingClock.Now);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var ex = await Assert.ThrowsAsync<PostgresException>(() => db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO control_logs (device_id, act_order, act_type, create_time)
            VALUES ({ids.ControlOnId}, 'AC-CLOSE', '1', now())
            """));
        Assert.Equal(PostgresErrorCodes.UniqueViolation, ex.SqlState);
        Assert.Equal("ux_control_logs_device_active", ex.ConstraintName);
    }

    [Fact]
    public async Task 命令历史_含作废与裁定留痕()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        // 旧命令先落库并作废(升级期冲突处置),再放开活动槽给保留命令
        var supersededId = await SeedPendingLogAsync(ids.ControlOnId, Infrastructure.BeijingClock.Now.AddMinutes(-40));
        long keptId;
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE control_logs
                SET superseded_at = now(), supersede_reason = '升级期冲突处置'
                WHERE id = {supersededId}
                """);
            keptId = await SeedPendingLogAsync(ids.ControlOnId, Infrastructure.BeijingClock.Now.AddMinutes(-20));
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE control_logs SET superseded_by = {keptId} WHERE id = {supersededId}
                """);
        }

        var admin = await fixture.AdminAsync();
        var history = await admin.GetEnvelopeAsync($"/api/industry-screen/valve/{ids.ControlOnId}/commands");
        Assert.True(history.Success, history.Message);
        var rows = history.Data.EnumerateArray().ToList();
        Assert.Contains(rows, r => r.GetProperty("id").GetInt64() == supersededId
                                   && r.GetProperty("state").GetString() == "superseded"
                                   && r.GetProperty("supersedeReason").GetString() == "升级期冲突处置");
        Assert.Contains(rows, r => r.GetProperty("id").GetInt64() == keptId
                                   && r.GetProperty("state").GetString() == "pending");
    }

    [Fact]
    public async Task 阀门查询与下发_非全域越权同形404()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var mine = await fixture.SeedScreenGraphAsync(marker, $"蔬菜{marker}");
        var foreignBase = await fixture.ForeignBaseIdAsync();
        var scoped = await fixture.CreateScopedUserAsync(
            marker, ["screen:view", "controller:control"], [foreignBase]);

        var query = await ReadAsync(await scoped.GetAsync($"/api/industry-screen/valve/{mine.ControlOnId}"));
        Assert.Equal(HttpStatusCode.NotFound, query.Status);
        Assert.Equal("阀门不存在或已禁用", query.Body.Message);

        var command = await ReadAsync(await scoped.PostJsonAsync(
            "/api/industry-screen/valve-command", new { deviceId = mine.ControlOnId, actOrder = "AC-OPEN" }));
        Assert.Equal(HttpStatusCode.NotFound, command.Status);
        Assert.Equal("控制器不存在、已禁用或未关联通讯节点", command.Body.Message);
    }

    private async Task<long> SeedPendingLogAsync(int deviceId, DateTime? createTime = null)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var log = new ControlLog
        {
            DeviceId = deviceId,
            ActOrder = "AC-OPEN",
            CreatorId = 1,
            CreateTime = createTime ?? Infrastructure.BeijingClock.Now,
        };
        db.ControlLogs.Add(log);
        await db.SaveChangesAsync();
        return log.Id;
    }

    private static async Task<(HttpStatusCode Status, IntegrationTestExtensions.Envelope Body)> ReadAsync(
        HttpResponseMessage response) =>
        (response.StatusCode, await response.ReadEnvelopeAsync());
}
