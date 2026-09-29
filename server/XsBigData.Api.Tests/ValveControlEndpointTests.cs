using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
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

    private async Task SeedPendingLogAsync(int deviceId)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        db.ControlLogs.Add(new ControlLog { DeviceId = deviceId, ActOrder = "AC-OPEN", CreatorId = 1 });
        await db.SaveChangesAsync();
    }

    private static async Task<(HttpStatusCode Status, IntegrationTestExtensions.Envelope Body)> ReadAsync(
        HttpResponseMessage response) =>
        (response.StatusCode, await response.ReadEnvelopeAsync());
}
