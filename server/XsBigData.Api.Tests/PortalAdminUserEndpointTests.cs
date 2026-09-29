using System.Net;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 门户账号审核管理端集成(2026-09-30 覆盖率批次 S2):驳回必填原因、驳回状态与原因回显、
/// 通过 + grantExpert 专家身份唯一授予口、同结论重复审核幂等、列表关键字/状态过滤。
/// 审核目标账号经真实注册接口落库(待审态),审核与管理面写路径全走进程级复用 admin 会话。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class PortalAdminUserEndpointTests(ServerFixture fixture)
{
    /// <summary>经真实注册接口造一个待审门户账号,返回登录名。</summary>
    private async Task<string> RegisterPendingAsync(string marker, string level = "Personal")
    {
        var loginName = $"au-{marker}";
        var anon = fixture.NewSessionClient();
        var (captchaId, code) = await fixture.NewPortalCaptchaAsync(anon);
        var registered = await anon.PostEnvelopeAsync("/api/portal/auth/register", new
        {
            loginName,
            password = "Portal#2026",
            captchaId,
            captchaCode = code,
            mobilePhone = "13801380021",
            level,
        });
        Assert.True(registered.Success, registered.Message);
        return loginName;
    }

    /// <summary>管理端执行账号审核,返回 (HTTP 状态, 信封)。</summary>
    private async Task<(HttpStatusCode Status, bool Success, string? Message)> ReviewAsync(int userId, bool approve, string? reason = null, bool grantExpert = false)
    {
        var admin = await fixture.AdminAsync();
        var res = await admin.PostJsonAsync($"/api/portal-admin/users/{userId}/review", new { approve, reason, grantExpert });
        var body = await res.ReadEnvelopeAsync();
        return (res.StatusCode, body.Success, body.Message);
    }

    [Fact]
    public async Task 账号审核_不存在404_驳回必填原因()
    {
        var missing = await ReviewAsync(99999999, approve: true);
        Assert.Equal(HttpStatusCode.NotFound, missing.Status);
        Assert.Equal("账号不存在", missing.Message);

        var loginName = await RegisterPendingAsync(ScreenSeedHelpers.NewMarker());
        var admin = await fixture.AdminAsync();
        var userId = await admin.FindPortalUserIdAsync(loginName);
        var noReason = await ReviewAsync(userId, approve: false);
        Assert.Equal(HttpStatusCode.OK, noReason.Status);
        Assert.False(noReason.Success);
        Assert.Equal("拒绝必须填写原因", noReason.Message);
    }

    [Fact]
    public async Task 账号审核_驳回_状态与原因列表回显()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var loginName = await RegisterPendingAsync(marker);
        var admin = await fixture.AdminAsync();
        var userId = await admin.FindPortalUserIdAsync(loginName);

        var review = await ReviewAsync(userId, approve: false, reason: "资料存疑");
        Assert.Equal(HttpStatusCode.OK, review.Status);
        Assert.True(review.Success, review.Message);

        var list = await admin.GetEnvelopeAsync($"/api/portal-admin/users?keyword={Uri.EscapeDataString(loginName)}");
        Assert.True(list.Success);
        var row = list.Data.GetProperty("items").EnumerateArray().First();
        Assert.Equal("Rejected", row.GetProperty("status").GetString());
        Assert.Equal("资料存疑", row.GetProperty("rejectReason").GetString());
    }

    [Fact]
    public async Task 账号审核_通过并授予专家_库内等级变更_同结论重复审核幂等()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var loginName = await RegisterPendingAsync(marker);
        var admin = await fixture.AdminAsync();
        var userId = await admin.FindPortalUserIdAsync(loginName);

        var review = await ReviewAsync(userId, approve: true, grantExpert: true);
        Assert.Equal(HttpStatusCode.OK, review.Status);
        Assert.True(review.Success, review.Message);

        var list = await admin.GetEnvelopeAsync($"/api/portal-admin/users?keyword={Uri.EscapeDataString(loginName)}");
        Assert.True(list.Success);
        var row = list.Data.GetProperty("items").EnumerateArray().First();
        Assert.Equal("Approved", row.GetProperty("status").GetString());
        // 专家是特权身份,唯一授予口在管理端审核动作(GrantExpert)
        Assert.Equal("Expert", row.GetProperty("level").GetString());

        // 同单二审:已通过再通过,幂等成功(库内状态不回退)
        var again = await ReviewAsync(userId, approve: true);
        Assert.Equal(HttpStatusCode.OK, again.Status);
        Assert.True(again.Success, again.Message);
    }

    [Fact]
    public async Task 账号列表_关键字与状态过滤()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var pendingName = await RegisterPendingAsync(marker);
        var admin = await fixture.AdminAsync();

        var byKeyword = await admin.GetEnvelopeAsync($"/api/portal-admin/users?keyword={Uri.EscapeDataString(pendingName)}");
        Assert.True(byKeyword.Success);
        var items = byKeyword.Data.GetProperty("items").EnumerateArray().ToList();
        Assert.NotEmpty(items);
        Assert.All(items, i => Assert.Contains(pendingName, i.GetProperty("loginName").GetString()));

        var byStatus = await admin.GetEnvelopeAsync($"/api/portal-admin/users?status=Pending&keyword={Uri.EscapeDataString(pendingName)}");
        Assert.True(byStatus.Success);
        Assert.Contains(byStatus.Data.GetProperty("items").EnumerateArray(),
            i => i.GetProperty("loginName").GetString() == pendingName);

        var rejected = await admin.GetEnvelopeAsync($"/api/portal-admin/users?status=Rejected&keyword={Uri.EscapeDataString(pendingName)}");
        Assert.True(rejected.Success);
        Assert.Empty(rejected.Data.GetProperty("items").EnumerateArray());
    }
}
