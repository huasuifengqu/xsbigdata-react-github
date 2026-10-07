using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using XsBigData.Api.Features.Alerts;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 告警连接守卫与 hub 分组(批次 F):守卫单轮 Sweep 直调(internal)断言
/// "stamp 轮换/停用/超龄 → 摘组并移除登记;健康项保留";hub 分组命名纯函数钉死。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class AlertConnectionGuardTests(ServerFixture fixture)
{
    private AlertConnectionGuard Guard =>
        fixture.Factory.Services.GetServices<Microsoft.Extensions.Hosting.IHostedService>()
            .OfType<AlertConnectionGuard>().Single();

    private async Task<(int UserId, string Stamp)> SeedUserAsync(bool active = true)
    {
        using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var user = new XsBigData.Api.Domain.Identity.User
        {
            Username = $"conn-{Guid.NewGuid():N}"[..20],
            PasswordHash = "argon2id-placeholder",
            DisplayName = "连接测试",
            SecurityStamp = AuthSession.NewStamp(),
            State = active,
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return (user.Id, user.SecurityStamp);
    }

    [Fact]
    public async Task 守卫单轮_健康项保留_失效与超龄摘除()
    {
        AlertConnectionRegistry.Connections.Clear();
        var (healthyId, healthyStamp) = await SeedUserAsync();
        var (revokedId, revokedStamp) = await SeedUserAsync();
        var (agedId, agedStamp) = await SeedUserAsync();
        // 停用账号的存量连接同样失效
        var (disabledId, disabledStamp) = await SeedUserAsync(active: false);

        var now = Environment.TickCount64;
        AlertConnectionRegistry.Connections["c-healthy"] = new AlertConnectionRegistration(healthyId, healthyStamp, ["base:0"], now);
        AlertConnectionRegistry.Connections["c-stale-stamp"] = new AlertConnectionRegistration(revokedId, "rotated-" + revokedStamp, ["base:0"], now);
        AlertConnectionRegistry.Connections["c-aged"] = new AlertConnectionRegistration(agedId, agedStamp, ["base:all"], now - (long)TimeSpan.FromHours(13).TotalMilliseconds);
        AlertConnectionRegistry.Connections["c-disabled"] = new AlertConnectionRegistration(disabledId, disabledStamp, ["base:0"], now);

        await Guard.SweepAsync(CancellationToken.None);

        Assert.True(AlertConnectionRegistry.Connections.ContainsKey("c-healthy"), "健康连接不得摘除");
        Assert.False(AlertConnectionRegistry.Connections.ContainsKey("c-stale-stamp"), "安全戳轮换的连接应摘除");
        Assert.False(AlertConnectionRegistry.Connections.ContainsKey("c-aged"), "超绝对会话上限的连接应摘除(登记自清理)");
        Assert.False(AlertConnectionRegistry.Connections.ContainsKey("c-disabled"), "停用账号的连接应摘除");

        Assert.True(AlertConnectionRegistry.Connections.TryRemove("c-healthy", out _));
    }

    [Fact]
    public async Task 不存在的连接id_摘组与通知不抛错_登记照常收敛()
    {
        AlertConnectionRegistry.Connections.Clear();
        var (userId, stamp) = await SeedUserAsync();
        // 未真实建连:hubContext 对未知连接的 Remove/Send 是内存空转,登记仍应被移除
        AlertConnectionRegistry.Connections["c-phantom"] = new AlertConnectionRegistration(userId, "mismatch", ["base:0"], Environment.TickCount64);

        await Guard.SweepAsync(CancellationToken.None);

        Assert.False(AlertConnectionRegistry.Connections.ContainsKey("c-phantom"));
    }

    [Fact]
    public void hub分组命名纯函数_三组语义钉死()
    {
        Assert.Equal("base:5", AlertHub.GroupForBase(5));
        Assert.Equal("base:all", AlertHub.GroupAll);
        Assert.Equal("base:0", AlertHub.GroupGlobal);
    }
}
