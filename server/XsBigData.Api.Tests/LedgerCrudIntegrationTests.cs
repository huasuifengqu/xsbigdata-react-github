using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 台账骨架与权限防线集成(批次 C):LedgerCrud 一处覆盖六类台账的骨架语义
/// (以 /api/sensors 全链为代表)、引用外键校验(B13,FK 500 → 业务文案)、
/// 数据范围真实下推(非全域只见本基地)、目标级提权校验、门户供需先审后显。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class LedgerCrudIntegrationTests(ServerFixture fixture)
{
    private async Task<int> CreateModelAsync(SessionClient admin, string name)
    {
        var body = await admin.PostEnvelopeAsync("/api/device-models", new { name, category = "Sensor" });
        Assert.True(body.Success, body.Message);
        // 创建类端点的 data 直接是自增 id(Number),非对象载荷
        return body.Data.ValueKind == System.Text.Json.JsonValueKind.Number
            ? body.Data.GetInt32()
            : body.Data.GetProperty("id").GetInt32();
    }

    private async Task<int> CreateCommAsync(SessionClient admin, string code, string name, int modelId, int baseId)
    {
        var body = await admin.PostEnvelopeAsync("/api/comms", new { code, name, modelId, baseId });
        Assert.True(body.Success, body.Message);
        return body.Data.ValueKind == System.Text.Json.JsonValueKind.Number
            ? body.Data.GetInt32()
            : body.Data.GetProperty("id").GetInt32();
    }

    private async Task<(bool Success, string? Message, int? Id)> CreateSensorAsync(
        SessionClient client, string code, string name, int modelId, int? commDeviceId)
    {
        var body = await client.PostEnvelopeAsync("/api/sensors", new { code, name, modelId, commDeviceId });
        var id = body.Success
            ? body.Data.ValueKind == System.Text.Json.JsonValueKind.Number
                ? body.Data.GetInt32()
                : body.Data.GetProperty("id").GetInt32()
            : 0;
        return (body.Success, body.Message, id);
    }

    [Fact]
    public async Task 台账全链_新增列表编辑删除()
    {
        var admin = await fixture.AdminClientAsync();
        var modelId = await CreateModelAsync(admin, $"型号-{Guid.NewGuid():N}"[..12]);

        var created = await CreateSensorAsync(admin, $"S-{Guid.NewGuid():N}"[..12], "温度传感器", modelId, null);
        Assert.True(created.Success, created.Message);
        var id = created.Id!.Value;

        var listed = await admin.GetEnvelopeAsync("/api/sensors?page=1&pageSize=50");
        Assert.True(listed.Success);

        var edited = await admin.PutEnvelopeAsync($"/api/sensors/{id}", new { code = $"S-{Guid.NewGuid():N}"[..12], name = "温度传感器改", modelId });
        Assert.True(edited.Success, edited.Message);

        var deleted = await admin.DeleteAsync($"/api/sensors/{id}");
        Assert.True((await deleted.ReadEnvelopeAsync()).Success);
    }

    [Fact]
    public async Task 引用外键不存在_业务文案而非FK500()
    {
        var admin = await fixture.AdminClientAsync();
        var modelId = await CreateModelAsync(admin, $"型号-{Guid.NewGuid():N}"[..12]);

        var badModel = await CreateSensorAsync(admin, $"S-{Guid.NewGuid():N}"[..12], "坏型号", 999999, null);
        Assert.False(badModel.Success);
        Assert.Equal("设备型号不存在", badModel.Message);

        var badComm = await CreateSensorAsync(admin, $"S-{Guid.NewGuid():N}"[..12], "坏通讯", modelId, 999999);
        Assert.False(badComm.Success);
        Assert.Equal("通讯设备不存在", badComm.Message);
    }

    [Fact]
    public async Task 数据范围_非全域账号只见本基地_提权操作被拒()
    {
        var admin = await fixture.AdminClientAsync();
        var marker = Guid.NewGuid().ToString("N")[..8];

        // 底料:两个基地各挂一套 通讯节点+传感器;可见性经由 通讯节点.基地 归属链判定
        var baseABody = await admin.PostEnvelopeAsync("/api/bases", new { name = $"基地A-{marker}" });
        var baseBBody = await admin.PostEnvelopeAsync("/api/bases", new { name = $"基地B-{marker}" });
        Assert.True(baseABody.Success && baseBBody.Success);
        var baseA = baseABody.Data.GetInt32();
        var baseB = baseBBody.Data.GetInt32();
        var modelId = await CreateModelAsync(admin, $"型号-{marker}");
        var commA = await CreateCommAsync(admin, $"C-A-{marker}", "通讯A", modelId, baseA);
        var commB = await CreateCommAsync(admin, $"C-B-{marker}", "通讯B", modelId, baseB);
        var sensorA = await CreateSensorAsync(admin, $"SA-{marker}", "甲地传感器", modelId, commA);
        var sensorB = await CreateSensorAsync(admin, $"SB-{marker}", "乙地传感器", modelId, commB);
        Assert.True(sensorA.Success && sensorB.Success);

        // 角色:仅 sensor:list + user:resetPwd 两个叶权限,数据范围非全域
        var role = await admin.PostEnvelopeAsync("/api/roles", new { name = $"传感员-{marker}", state = true, dataScopeAll = false });
        Assert.True(role.Success, role.Message);
        var roleId = role.Data.GetInt32();
        var menuIds = await admin.FindMenuIdsByPermsAsync("sensor:list", "user:resetPwd");
        Assert.True((await admin.PutEnvelopeAsync($"/api/roles/{roleId}/menus", new { menuIds })).Success);

        // 用户:角色 + 仅基地A
        var username = $"scoped-{marker}"[..15];
        Assert.True((await admin.PostEnvelopeAsync("/api/users", new { username, displayName = "甲地传感员", password = ServerFixture.AdminPassword })).Success);
        var meAdmin = await admin.GetEnvelopeAsync("/api/auth/me");
        var adminId = meAdmin.Data.GetProperty("user").GetProperty("id").GetInt32();
        var users = await admin.GetEnvelopeAsync($"/api/users?page=1&pageSize=100");
        var userId = 0;
        foreach (var item in users.Data.GetProperty("items").EnumerateArray())
        {
            if (item.GetProperty("username").GetString() == username)
            {
                userId = item.GetProperty("id").GetInt32();
            }
        }

        Assert.True(userId > 0, "新建用户未出现在列表");
        // 用户-角色/基地分配是 PUT(UserEndpoints)
        Assert.True((await admin.PutEnvelopeAsync($"/api/users/{userId}/roles", new { roleIds = new[] { roleId } })).Success);
        Assert.True((await admin.PutEnvelopeAsync($"/api/users/{userId}/bases", new { baseIds = new[] { baseA } })).Success);

        // 数据范围:scoped 账号只见基地A的传感器
        var scoped = await fixture.LoginAsync(fixture.NewSessionClient(), username, ServerFixture.AdminPassword);
        var visible = await scoped.GetEnvelopeAsync("/api/sensors?page=1&pageSize=100");
        Assert.True(visible.Success);
        var names = new List<string>();
        foreach (var item in visible.Data.GetProperty("items").EnumerateArray())
        {
            names.Add(item.GetProperty("name").GetString() ?? string.Empty);
        }

        Assert.Contains("甲地传感器", names);
        Assert.DoesNotContain("乙地传感器", names);

        // 提权防线:scoped(持 user:resetPwd)重置 admin 密码 → 目标权限集高于操作者,拒绝
        var escalation = await scoped.PutEnvelopeAsync($"/api/users/{adminId}/password", new { password = ServerFixture.RotatedPassword });
        Assert.False(escalation.Success);
        // RejectIfEscalationAsync 的业务文案(审计记"越权操作被拒绝",响应回权限不足口径)
        Assert.Contains("权限不足", escalation.Message);
        Assert.Contains("无法对其重置密码", escalation.Message);
    }

    [Fact]
    public async Task 门户供需_先审后显()
    {
        // 发布写路径经门户 /state 令牌绑定,集成测试基建暂不支持(方案 §十已留探针/自愈);
        // 先审后显语义以直插种子(PendingReview + Published)钉公开面可见性
        var portal = await fixture.RegisterApprovedPortalUserAsync($"supply-{Guid.NewGuid():N}"[..17]);
        var marker = Guid.NewGuid().ToString("N")[..8];
        var portalUserId = (await portal.GetEnvelopeAsync("/api/portal/auth/me"))
            .Data.GetProperty("id").GetInt32();

        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigData.Api.Infrastructure.Data.XsBigDataDbContext>();
            var now = Infrastructure.BeijingClock.Now;
            db.PortalSupplyDemands.AddRange(
                new XsBigData.Api.Domain.Portal.PortalSupplyDemand
                {
                    Category = Domain.Portal.PortalSupplyCategory.Land,
                    Title = $"待审水田{marker}",
                    Content = $"待审内容占位,长度占位十二字以上,{marker}",
                    ContactPhone = "13801380005",
                    UserId = portalUserId,
                    Status = Domain.Portal.PortalSupplyStatus.PendingReview,
                    CreateTime = now,
                    UpdateTime = now,
                },
                new XsBigData.Api.Domain.Portal.PortalSupplyDemand
                {
                    Category = Domain.Portal.PortalSupplyCategory.Land,
                    Title = $"已发水田{marker}",
                    Content = $"已发内容占位,长度占位十二字以上,{marker}",
                    ContactPhone = "13801380005",
                    UserId = portalUserId,
                    Status = Domain.Portal.PortalSupplyStatus.Published,
                    CreateTime = now,
                    UpdateTime = now,
                });
            await db.SaveChangesAsync();
        }

        var publicList = await portal.GetEnvelopeAsync("/api/portal/supply-demands?page=1&pageSize=50");
        Assert.True(publicList.Success);
        var raw = publicList.Data.GetProperty("items").GetRawText();
        Assert.Contains($"已发水田{marker}", raw);
        Assert.DoesNotContain($"待审水田{marker}", raw);
    }
}
