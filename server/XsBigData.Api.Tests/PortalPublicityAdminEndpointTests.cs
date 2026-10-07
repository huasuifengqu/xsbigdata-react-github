using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 门户公示管理端集成(2026-09-30 覆盖率批次 S2):公示直发直控的创建/更新/开关与
/// 门户公开面"进行中/存档"口径。管理面写路径走进程级复用的 admin 会话,
/// 门户侧读经独立 Host 门户会话(门户写路径纪律:一律 NewIsolatedPortalWriteClientAsync)。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class PortalPublicityAdminEndpointTests(ServerFixture fixture)
{
    private static Task<SessionClient>? portal;

    /// <summary>门户会话(独立 Host,进程级复用;本类门户侧只读,不占门户写限流桶)。</summary>
    private Task<SessionClient> PortalAsync() =>
        portal ??= fixture.NewIsolatedPortalWriteClientAsync($"pub-{ScreenSeedHelpers.NewMarker()}");

    private async Task<int> CreatePublicityAsync(string title, DateTime? start = null, DateTime? end = null)
    {
        var admin = await fixture.AdminAsync();
        var body = await admin.PostEnvelopeAsync("/api/portal-admin/project-publicities", new
        {
            title,
            content = $"{title} 正文第一段\n\n第二段<script>alert(1)</script>",
            author = "公示发布单位",
            digest = $"{title}-摘要",
            startDate = start,
            endDate = end,
        });
        Assert.True(body.Success, body.Message);
        return body.Data.GetInt32();
    }

    private async Task<bool> TogglePublicityAsync(int id)
    {
        var admin = await fixture.AdminAsync();
        var body = await admin.PostEnvelopeAsync($"/api/portal-admin/project-publicities/{id}/toggle", new { });
        return body.Success;
    }

    /// <summary>按动作名 + 标题 marker 取审计详情列表,按落库序返回(审查 M-6 断言基建)——
    /// marker 全局唯一,并行用例互不干扰;数量与文案由用例逐条钉死(漏写/多写都红)。</summary>
    private async Task<List<string>> PublicityAuditContentsAsync(string eventType, string marker)
    {
        using var scope = fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        return await db.AuditLogs.AsNoTracking()
            .Where(a => a.EventType == eventType && a.Content.Contains(marker))
            .OrderBy(a => a.Id)
            .Select(a => a.Content)
            .ToListAsync();
    }

    [Fact]
    public async Task 公示创建与详情_纯文本转义成HTML落库_详情回读含创建时间()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var id = await CreatePublicityAsync($"公示-{marker}");

        var admin = await fixture.AdminAsync();
        var detail = await admin.GetEnvelopeAsync($"/api/portal-admin/project-publicities/{id}");
        Assert.True(detail.Success, detail.Message);
        // 管理端录入的是纯文本,服务端转义为 HTML 落库——script 标签不得原样存在
        Assert.Contains("&lt;script&gt;", detail.Data.GetProperty("contentHtml").GetString());
        Assert.Equal($"公示-{marker}", detail.Data.GetProperty("title").GetString());
        Assert.Equal("公示发布单位", detail.Data.GetProperty("author").GetString());
        // 审查 X-7 回归:详情投影必须带 createTime(前端声明必填)
        Assert.Equal(System.Text.Json.JsonValueKind.String, detail.Data.GetProperty("createTime").ValueKind);
    }

    [Fact]
    public async Task 公示创建与更新_开始晚于结束一律被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();

        var badCreate = await admin.PostEnvelopeAsync("/api/portal-admin/project-publicities", new
        {
            title = $"倒置-{marker}",
            content = "正文",
            startDate = Infrastructure.BeijingClock.Now.AddDays(10),
            endDate = Infrastructure.BeijingClock.Now.AddDays(5),
        });
        Assert.False(badCreate.Success);
        Assert.Equal("申报开始日期不能晚于结束日期", badCreate.Message);

        var id = await CreatePublicityAsync($"倒置更新-{marker}");
        var badUpdate = await admin.PutEnvelopeAsync($"/api/portal-admin/project-publicities/{id}", new
        {
            title = $"倒置更新-{marker}",
            content = "正文",
            startDate = Infrastructure.BeijingClock.Now.AddDays(10),
            endDate = Infrastructure.BeijingClock.Now.AddDays(5),
        });
        Assert.False(badUpdate.Success);
        Assert.Equal("申报开始日期不能晚于结束日期", badUpdate.Message);
    }

    [Fact]
    public async Task 公示更新字段落库_开关两连翻状态与文案()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var id = await CreatePublicityAsync($"待改-{marker}");
        var admin = await fixture.AdminAsync();

        var updated = await admin.PutEnvelopeAsync($"/api/portal-admin/project-publicities/{id}", new
        {
            title = $"已改-{marker}",
            content = "更新后的正文",
            author = "新单位",
            digest = "新摘要",
            sourceUrl = "https://example.gov.cn/notice",
        });
        Assert.True(updated.Success, updated.Message);

        var detail = await admin.GetEnvelopeAsync($"/api/portal-admin/project-publicities/{id}");
        Assert.Equal($"已改-{marker}", detail.Data.GetProperty("title").GetString());
        Assert.Equal("新单位", detail.Data.GetProperty("author").GetString());
        Assert.Equal("新摘要", detail.Data.GetProperty("digest").GetString());
        Assert.Equal("https://example.gov.cn/notice", detail.Data.GetProperty("sourceUrl").GetString());

        var ended = await admin.PostEnvelopeAsync($"/api/portal-admin/project-publicities/{id}/toggle", new { });
        Assert.True(ended.Success, ended.Message);
        Assert.Equal("已结束", ended.Message);

        var resumed = await admin.PostEnvelopeAsync($"/api/portal-admin/project-publicities/{id}/toggle", new { });
        Assert.True(resumed.Success, resumed.Message);
        Assert.Equal("已恢复进行中", resumed.Message);
    }

    [Fact]
    public async Task 公示创建修改开关_各落一条审计()
    {
        // 安全审查 M-6 回归:创建/修改/上线下线三个管理动作逐一断言审计留痕——
        // 动作名 + 详情文案(公示 Id/标题、上下线结果、操作者)全部钉死
        var marker = ScreenSeedHelpers.NewMarker();
        var title = $"审计公示-{marker}";
        var id = await CreatePublicityAsync(title);
        var createdLog = Assert.Single(await PublicityAuditContentsAsync("门户公示创建", marker));
        Assert.Contains($"创建公示「{title}」", createdLog);
        // 详情含 SaveChanges 回填的新公示 Id
        Assert.Contains($"(Id:{id})", createdLog);

        var admin = await fixture.AdminAsync();
        var updated = await admin.PutEnvelopeAsync($"/api/portal-admin/project-publicities/{id}", new
        {
            title,
            content = "审计更新后的正文",
        });
        Assert.True(updated.Success, updated.Message);
        var updatedLog = Assert.Single(await PublicityAuditContentsAsync("门户公示修改", marker));
        Assert.Contains($"修改公示「{title}」(Id:{id}),操作人:", updatedLog);

        var ended = await admin.PostEnvelopeAsync($"/api/portal-admin/project-publicities/{id}/toggle", new { });
        Assert.True(ended.Success, ended.Message);
        var offlineLog = Assert.Single(await PublicityAuditContentsAsync("门户公示上线下线", marker));
        Assert.Contains($"下线公示「{title}」(Id:{id}),操作人:", offlineLog);

        // 再翻回:上线分支文案同形态,两次开关共两条(按落库序最后一条为上线)
        var resumed = await admin.PostEnvelopeAsync($"/api/portal-admin/project-publicities/{id}/toggle", new { });
        Assert.True(resumed.Success, resumed.Message);
        var toggledLogs = await PublicityAuditContentsAsync("门户公示上线下线", marker);
        Assert.Equal(2, toggledLogs.Count);
        Assert.Contains($"上线公示「{title}」(Id:{id}),操作人:", toggledLogs[^1]);
    }

    [Fact]
    public async Task 公示详情与开关_不存在均404()
    {
        var admin = await fixture.AdminAsync();
        var detail = await admin.GetAsync("/api/portal-admin/project-publicities/99999999");
        Assert.Equal(HttpStatusCode.NotFound, detail.StatusCode);

        var toggleRes = await admin.PostJsonAsync("/api/portal-admin/project-publicities/99999999/toggle", new { });
        Assert.Equal(HttpStatusCode.NotFound, toggleRes.StatusCode);
    }

    [Fact]
    public async Task 门户公示面_默认仅进行中_scope_all含存档_存档详情仍可查()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var activeId = await CreatePublicityAsync($"门户在挂-{marker}");
        var archivedId = await CreatePublicityAsync($"门户存档-{marker}");
        Assert.True(await TogglePublicityAsync(archivedId), "关停公示失败");

        var portal = await PortalAsync();
        var activeList = await portal.GetEnvelopeAsync("/api/portal/projects?page=1&pageSize=50");
        Assert.True(activeList.Success, activeList.Message);
        var activeRaw = activeList.Data.GetProperty("items").GetRawText();
        Assert.Contains($"门户在挂-{marker}", activeRaw);
        Assert.DoesNotContain($"门户存档-{marker}", activeRaw);

        var allList = await portal.GetEnvelopeAsync("/api/portal/projects?page=1&pageSize=50&scope=all");
        Assert.True(allList.Success);
        var allRaw = allList.Data.GetProperty("items").GetRawText();
        Assert.Contains($"门户在挂-{marker}", allRaw);
        Assert.Contains($"门户存档-{marker}", allRaw);

        // 公示存档永久可查:详情不限 Active(能否申报由提交接口另行校验)
        var archivedDetail = await portal.GetEnvelopeAsync($"/api/portal/projects/{archivedId}");
        Assert.True(archivedDetail.Success, archivedDetail.Message);
        Assert.Equal($"门户存档-{marker}", archivedDetail.Data.GetProperty("title").GetString());
    }
}
