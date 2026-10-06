using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 密码策略端点集成(密码方案批次 3):匿名策略文案(管理端/门户两处)、登录态随机口令建议、
/// 系统设置侧自定义违禁词的回显/保存往返与权限闸、保存词表对设密路径的即时生效。
/// 词表是全局单值状态:凡保存词表的用例结束时一律清空恢复默认,不污染其他用例的设密判据。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class PasswordPolicyEndpointTests(ServerFixture fixture)
{
    /// <summary>词表存储键(与 PasswordPolicySetting.CustomDenyTokensKey 同值,测试侧直查库断言用)。</summary>
    private const string DenyTokensKey = "security.password.custom_deny_tokens";

    // ---- 策略文案(匿名) ----

    [Fact]
    public async Task 策略文案_未登录两处匿名可达_文案非空()
    {
        var anon = fixture.NewSessionClient();

        var web = await anon.GetEnvelopeAsync("/api/auth/password-policy");
        Assert.True(web.Success, web.Message);
        Assert.False(string.IsNullOrWhiteSpace(web.Data.GetProperty("description").GetString()));

        var portal = await anon.GetEnvelopeAsync("/api/portal/auth/password-policy");
        Assert.True(portal.Success, portal.Message);
        Assert.False(string.IsNullOrWhiteSpace(portal.Data.GetProperty("description").GetString()));
    }

    [Fact]
    public async Task 策略文案_管理端与门户同源_内容即Describe()
    {
        // 决策 13:两端共用一个 Describe——契约单 schema 单守卫的前提是内容恒等
        var anon = fixture.NewSessionClient();
        var web = await anon.GetEnvelopeAsync("/api/auth/password-policy");
        var portal = await anon.GetEnvelopeAsync("/api/portal/auth/password-policy");
        var description = web.Data.GetProperty("description").GetString();
        Assert.Equal(description, portal.Data.GetProperty("description").GetString());
        Assert.Contains("15-128", description);
    }

    // ---- 随机口令建议 ----

    [Fact]
    public async Task 随机建议_未登录_401()
    {
        var anon = fixture.NewSessionClient();
        var res = await anon.GetAsync("/api/auth/password-policy/random");
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task 随机建议_登录态_产物对已配置词表全量合规()
    {
        var admin = await fixture.AdminAsync();

        // 先配置一个自定义违禁词再拿建议:产物必须对「内置词表 + 该词」的全量校验合规
        // (生成即合规的形态契约;端点内实时读词接线由本用例消费,过滤细节由 PasswordRandomizerTests 钉住)
        Assert.True((await admin.PutEnvelopeAsync("/api/settings/password-policy",
            new { customDenyTokens = "orchard" })).Success);
        try
        {
            var tokens = await LoadTokensFromDbAsync();
            for (var i = 0; i < 8; i++)
            {
                var res = await admin.GetEnvelopeAsync("/api/auth/password-policy/random");
                Assert.True(res.Success, res.Message);
                var pwd = res.Data.GetProperty("password").GetString();
                Assert.False(string.IsNullOrWhiteSpace(pwd));
                Assert.Equal(23, pwd!.Length);
                // 生成即可保存:对 admin 账号 + 当前词表做全量策略校验必须零错误
                Assert.Null(PasswordPolicy.ValidateForAccount("admin", pwd, null, tokens));
            }
        }
        finally
        {
            // 清空恢复默认:词表是全局状态,不得泄漏到其他用例
            Assert.True((await admin.PutEnvelopeAsync("/api/settings/password-policy",
                new { customDenyTokens = "" })).Success);
        }
    }

    // ---- 违禁词配置(设置端点) ----

    [Fact]
    public async Task 违禁词_保存后回显一致_归一化小写去重_清空即删行()
    {
        var admin = await fixture.AdminAsync();

        var saved = await admin.PutEnvelopeAsync("/api/settings/password-policy", new
        {
            customDenyTokens = "XishanAgri\nNongKeYuan\nxishanagri", // 大小写混排 + 重复词条
        });
        Assert.True(saved.Success, saved.Message);

        var read = await admin.GetEnvelopeAsync("/api/settings/password-policy");
        Assert.True(read.Success);
        // 保存侧归一化:小写、去重、每行一词
        Assert.Equal("xishanagri\nnongkeyuan", read.Data.GetProperty("customDenyTokens").GetString());

        // 清空 = 删行 = 恢复仅内置词表的默认(空值删行走既有 settings 写路径语义)
        Assert.True((await admin.PutEnvelopeAsync("/api/settings/password-policy",
            new { customDenyTokens = "" })).Success);
        var cleared = await admin.GetEnvelopeAsync("/api/settings/password-policy");
        Assert.Equal(JsonValueKind.Null, cleared.Data.GetProperty("customDenyTokens").ValueKind);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        Assert.Null(await db.SystemSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == DenyTokensKey));
    }

    [Fact]
    public async Task 违禁词_非法词条被拒_不落库()
    {
        var admin = await fixture.AdminAsync();

        var tooShort = await admin.PutEnvelopeAsync("/api/settings/password-policy", new { customDenyTokens = "ab" });
        Assert.False(tooShort.Success);
        Assert.Contains("长度须为 3-32", tooShort.Message);

        var nonAscii = await admin.PutEnvelopeAsync("/api/settings/password-policy",
            new { customDenyTokens = "锡山农业" });
        Assert.False(nonAscii.Success);
        Assert.Contains("只能包含英文、数字与半角符号", nonAscii.Message);

        // 业务失败即不落库(全量校验在 StageSettingsAsync 之前)
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        Assert.Null(await db.SystemSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == DenyTokensKey));
    }

    [Fact]
    public async Task 违禁词_保存后设密路径即时生效()
    {
        // 接线证明:设置端点保存的词必须立刻进入设密判据——拿与词表冲突的样本打自助改密,
        // 被黑名单文案打回;批次 2 六入口的实时读词链路吃到的正是本端点写入的库值
        var admin = await fixture.AdminAsync();
        Assert.True((await admin.PutEnvelopeAsync("/api/settings/password-policy",
            new { customDenyTokens = "orchard" })).Success);
        try
        {
            var change = await admin.PostEnvelopeAsync("/api/auth/password", new
            {
                oldPassword = ServerFixture.AdminPassword,
                newPassword = ServerFixture.RotatedPassword, // Orchard#Plough2026 小写含 orchard
            });
            Assert.False(change.Success);
            Assert.Contains("易被猜测", change.Message);
        }
        finally
        {
            Assert.True((await admin.PutEnvelopeAsync("/api/settings/password-policy",
                new { customDenyTokens = "" })).Success);
        }
    }

    // ---- 权限闸 ----

    [Fact]
    public async Task 策略配置_无权限账号_403_随机建议不挂权限码()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var nobody = await fixture.CreateScopedUserAsync(marker, []);

        var deniedGet = await nobody.GetAsync("/api/settings/password-policy");
        Assert.Equal(HttpStatusCode.Forbidden, deniedGet.StatusCode);

        // 403 是授权层纯 Forbid(ProblemDetails,信封之外),走裸请求断状态码
        var deniedPut = await nobody.PutJsonAsync("/api/settings/password-policy",
            new { customDenyTokens = "abc" });
        Assert.Equal(HttpStatusCode.Forbidden, deniedPut.StatusCode);

        // 随机建议是全员自助能力:登录态即可,不挂权限码
        var suggestion = await nobody.GetEnvelopeAsync("/api/auth/password-policy/random");
        Assert.True(suggestion.Success, suggestion.Message);
    }

    // ---- 共享辅助 ----

    private async Task<IReadOnlyList<string>> LoadTokensFromDbAsync()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var stored = (await db.SystemSettings.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Key == DenyTokensKey))?.Value;
        return PasswordDenyList.FromStored(stored);
    }
}
