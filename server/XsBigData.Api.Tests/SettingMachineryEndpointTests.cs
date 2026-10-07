using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using XsBigData.Api.Domain.System;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 系统设置(外部服务/地图)与无人农机配置端点集成(覆盖率批次 S3,共享 Host 档)。
/// 设置是全局单行状态:每个用例先自写 marker 配置再断言,保证用例间互不依赖;
/// 需要桩上游的连通性/代登链路见 SettingsExternalProxyStubTests(隔离 Host + 出站桩)。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class SettingMachineryEndpointTests(ServerFixture fixture)
{
    private Task<SessionClient> AdminAsync() => fixture.AdminAsync();

    // ---- 外部服务地址 ----

    [Fact]
    public async Task 外部服务_保存后读回一致_清空即删除()
    {
        var admin = await AdminAsync();
        var marker = ScreenSeedHelpers.NewMarker();

        var saved = await admin.PutEnvelopeAsync("/api/settings/external", new
        {
            bi9930 = $"https://bi-{marker}.example.com",
            insect = $"https://insect-{marker}.example.com",
            huace = "", // 清空 = 删除
            power = $"https://power-{marker}.example.com",
        });
        Assert.True(saved.Success, saved.Message);

        var read = await admin.GetEnvelopeAsync("/api/settings/external");
        Assert.True(read.Success);
        Assert.Equal($"https://bi-{marker}.example.com", read.Data.GetProperty("bi9930").GetString());
        Assert.Equal($"https://insect-{marker}.example.com", read.Data.GetProperty("insect").GetString());
        Assert.Equal(JsonValueKind.Null, read.Data.GetProperty("huace").ValueKind);
        Assert.Equal($"https://power-{marker}.example.com", read.Data.GetProperty("power").GetString());
    }

    [Fact]
    public async Task 外部服务_格式非法与私网地址_拒()
    {
        var admin = await AdminAsync();

        var badScheme = await admin.PutEnvelopeAsync("/api/settings/external", new { bi9930 = "ftp://x.example" });
        Assert.False(badScheme.Success);
        Assert.Contains("外部服务地址格式无效", badScheme.Message);

        var reserved = await admin.PutEnvelopeAsync("/api/settings/external", new { insect = "http://169.254.169.254/latest" });
        Assert.False(reserved.Success);
        Assert.Contains("内网/保留地址", reserved.Message);

        var localhost = await admin.PutEnvelopeAsync("/api/settings/external", new { huace = "http://localhost:6379" });
        Assert.False(localhost.Success);
        Assert.Contains("内网/保留地址", localhost.Message);
    }

    // ---- 地图服务 ----

    [Fact]
    public async Task 地图配置_非法提供方拒_合法保存后读回()
    {
        var admin = await AdminAsync();
        var marker = ScreenSeedHelpers.NewMarker();

        var badProvider = await admin.PutEnvelopeAsync("/api/settings/map", new { provider = "google" });
        Assert.False(badProvider.Success);
        Assert.Contains("不支持的地图提供方", badProvider.Message);

        var saved = await admin.PutEnvelopeAsync("/api/settings/map", new
        {
            provider = "gaode",
            keyGaode = $"gaode-key-{marker}",
            keyTencent = "", // 空串视为未配置(删除)
        });
        Assert.True(saved.Success, saved.Message);

        var read = await admin.GetEnvelopeAsync("/api/settings/map");
        Assert.True(read.Success);
        Assert.Equal("gaode", read.Data.GetProperty("provider").GetString());
        Assert.Equal($"gaode-key-{marker}", read.Data.GetProperty("keyGaode").GetString());
        Assert.Equal(JsonValueKind.Null, read.Data.GetProperty("keyTencent").ValueKind);
    }

    [Fact]
    public async Task 地图配置_清空提供方_四键全删()
    {
        var admin = await AdminAsync();
        Assert.True((await admin.PutEnvelopeAsync("/api/settings/map",
            new { provider = "baidu", keyBaidu = "tmp-key" })).Success);

        // 全空表单:provider 空串归一为 null → 四键全部删除(未配置)
        Assert.True((await admin.PutEnvelopeAsync("/api/settings/map",
            new { provider = "", keyBaidu = "" })).Success);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var left = await db.SystemSettings.CountAsync(s =>
            s.Key == "map.provider" || s.Key == "map.key.baidu");
        Assert.Equal(0, left);
    }

    [Fact]
    public async Task 地图配置读取_无任一权限403_仅大屏权限200()
    {
        // 安全审查 L-17:三家具 Key 不再"仅登录"可读——screen:view / systemSetting:manage
        // 任一即可;持全量权限的管理员读取路径已在上方"地图配置_非法提供方拒_合法保存后读回"覆盖
        var marker = ScreenSeedHelpers.NewMarker();

        // 两项权限皆无的登录账号 → 403(授权层纯 Forbid,信封之外)
        var noPerm = await fixture.CreateScopedUserAsync($"map-n-{marker}", []);
        var forbidden = await noPerm.GetAsync("/api/settings/map");
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);

        // 仅持大屏权限(无设置权限)→ 200 且信封成功,大屏地图加载不受影响
        var screenOnly = await fixture.CreateScopedUserAsync($"map-s-{marker}", [AppPermissions.ScreenView]);
        var read = await screenOnly.GetEnvelopeAsync("/api/settings/map");
        Assert.True(read.Success, read.Message);
        Assert.True(read.Data.TryGetProperty("provider", out _), "大屏权限账号应能读到地图配置");
    }

    // ---- 连通性探测(无桩臂:未知服务 / 未配置 / 地址非法) ----

    [Fact]
    public async Task 连通性探测_未知服务与未配置_404()
    {
        var admin = await AdminAsync();

        var unknown = await admin.GetAsync("/api/settings/proxy/no-such-service/probe");
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Contains("未知的外部服务", await unknown.Content.ReadAsStringAsync());

        // 先清空 huace 键再探测:已知名但未配置地址
        Assert.True((await admin.PutEnvelopeAsync("/api/settings/external", new { huace = "" })).Success);
        var unconfigured = await admin.GetAsync("/api/settings/proxy/huace/probe");
        Assert.Equal(HttpStatusCode.NotFound, unconfigured.StatusCode);
        Assert.Contains("未配置地址", await unconfigured.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task 连通性探测_直写库绕过校验的非法地址_502()
    {
        // 写入侧校验只管设置页;直写 system_settings 可塞进任意串——使用侧必须兜底
        var admin = await AdminAsync();
        await SetSettingRawAsync("external.bi9930", "not-a-url-at-all");

        var res = await admin.GetAsync("/api/settings/proxy/bi9930/probe");
        Assert.Equal(HttpStatusCode.BadGateway, res.StatusCode);
        Assert.Contains("地址无效", await res.Content.ReadAsStringAsync());
    }

    // ---- 无人农机配置 ----

    [Fact]
    public async Task 农机配置_保存后读回_密码只回已配置标记不回显()
    {
        var admin = await AdminAsync();
        var marker = ScreenSeedHelpers.NewMarker();

        var saved = await admin.PutEnvelopeAsync("/api/machinery/config", new
        {
            baseUrl = $"https://mach-{marker}.example.com",
            username = $"um-{marker}",
            password = "Um#Password1",
        });
        Assert.True(saved.Success, saved.Message);

        var read = await admin.GetEnvelopeAsync("/api/machinery/config");
        Assert.True(read.Success);
        Assert.Equal($"https://mach-{marker}.example.com", read.Data.GetProperty("baseUrl").GetString());
        Assert.Equal($"um-{marker}", read.Data.GetProperty("username").GetString());
        Assert.True(read.Data.GetProperty("hasPassword").GetBoolean());
        // 密码永不回显:响应对象只有 baseUrl/username/hasPassword 三个字段
        Assert.False(read.Data.TryGetProperty("password", out _), "配置读取不得回显密码字段");

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var encRow = await db.SystemSettings.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Key == "external.machinery.password");
        Assert.NotNull(encRow);
        Assert.NotEqual("Um#Password1", encRow!.Value); // 库内必须是密文
    }

    [Fact]
    public async Task 农机配置_地址非法或私网_拒_密码留空不改()
    {
        var admin = await AdminAsync();
        var marker = ScreenSeedHelpers.NewMarker();

        Assert.True((await admin.PutEnvelopeAsync("/api/machinery/config", new
        {
            baseUrl = $"https://mach-{marker}.example.com",
            username = "um",
            password = "Um#Password1",
        })).Success);
        var before = await RawSettingAsync("external.machinery.password");

        var badScheme = await admin.PutEnvelopeAsync("/api/machinery/config", new { baseUrl = "relative/path" });
        Assert.False(badScheme.Success);
        Assert.Contains("外部服务地址格式无效", badScheme.Message);

        var reserved = await admin.PutEnvelopeAsync("/api/machinery/config", new { baseUrl = "http://10.0.0.9/" });
        Assert.False(reserved.Success);
        Assert.Contains("内网/保留地址", reserved.Message);

        // 密码留空 = 不修改:地址/账号照常更新,密文原样保留
        var keep = await admin.PutEnvelopeAsync("/api/machinery/config", new
        {
            baseUrl = $"https://mach2-{marker}.example.com",
            username = "um-next",
            password = "",
        });
        Assert.True(keep.Success, keep.Message);
        Assert.Equal(before, await RawSettingAsync("external.machinery.password"));
        Assert.Equal($"https://mach2-{marker}.example.com",
            (await admin.GetEnvelopeAsync("/api/machinery/config")).Data.GetProperty("baseUrl").GetString());
    }

    [Fact]
    public async Task 农机嵌入地址_未配置_404提示维护()
    {
        var admin = await AdminAsync();
        await ClearMachineryConfigAsync();

        var res = await admin.GetAsync("/api/machinery/view-url");
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
        Assert.Contains("未配置", await res.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task 农机嵌入地址_密文损坏_502提示重存密码()
    {
        var admin = await AdminAsync();
        var marker = ScreenSeedHelpers.NewMarker();
        Assert.True((await admin.PutEnvelopeAsync("/api/machinery/config", new
        {
            baseUrl = $"https://mach-decrypt-{marker}.example.com",
            username = "um",
            password = "Um#Password1",
        })).Success);
        await SetSettingRawAsync("external.machinery.password", "corrupted-cipher-not-protected");

        var res = await admin.GetAsync("/api/machinery/view-url");
        Assert.Equal(HttpStatusCode.BadGateway, res.StatusCode);
        Assert.Contains("解密失败", await res.Content.ReadAsStringAsync());
    }

    // ---- 共享辅助 ----

    private async Task<string?> RawSettingAsync(string key)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        return (await db.SystemSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == key))?.Value;
    }

    /// <summary>绕过 API 直写设置行(模拟"DB 凭据泄露/内部误操作"路径)。</summary>
    private async Task SetSettingRawAsync(string key, string value)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var row = await db.SystemSettings.FirstOrDefaultAsync(s => s.Key == key);
        if (row is null)
        {
            db.SystemSettings.Add(new SystemSetting { Key = key, Value = value });
        }
        else
        {
            row.Value = value;
        }

        await db.SaveChangesAsync();
    }

    private async Task ClearMachineryConfigAsync()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        await db.SystemSettings
            .Where(s => s.Key == "external.machinery"
                || s.Key == "external.machinery.username"
                || s.Key == "external.machinery.password")
            .ExecuteDeleteAsync();
    }
}
