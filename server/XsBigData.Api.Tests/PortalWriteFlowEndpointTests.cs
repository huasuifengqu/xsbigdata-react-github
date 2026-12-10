using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 门户写路径全链集成(2026-09-30 覆盖率批次 S2):项目申报状态机(提交/撤回/窗口/附件位)、
/// 管理端先审后显(通过/驳回/重复审核幂等/撤回单不可审)、验收录入唯一性与双向回显、
/// 供需先审后显与发布者侧操作(撤销/修改/删除/图片位/在途上限)、留言三端(用户/专家/管理端)、
/// 文档附件上传(归属登记/尺寸上限/配额)。
/// 探针结论(ServerFixture):进程内只允许一个门户写客户端,故全部门户写用例共用
/// 单个专家身份客户端;门户写桶 30 次/分/IP 由客户端预算闸按窗口 sleep 规避;
/// 附件配额用例只清理它们各自创建的记录和文件。
/// 管理面写路径全走进程级复用 admin 会话。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class PortalWriteFlowEndpointTests(ServerFixture fixture)
{
    private static SessionClient? portal;
    private static int? portalUserId;

    /// <summary>进程内唯一的门户写客户端(专家身份,双罐),预算闸在客户端 Handler 上。</summary>
    private async Task<SessionClient> PortalAsync() =>
        portal ??= await fixture.NewIsolatedPortalWriteClientAsync($"flow-{ScreenSeedHelpers.NewMarker()}");

    private async Task<int> CreatePublicityAsync(string title, DateTime? start = null, DateTime? end = null)
    {
        var admin = await fixture.AdminAsync();
        var body = await admin.PostEnvelopeAsync("/api/portal-admin/project-publicities", new
        {
            title,
            content = $"{title} 正文",
            startDate = start,
            endDate = end,
        });
        Assert.True(body.Success, body.Message);
        return body.Data.GetInt32();
    }

    /// <summary>门户提交申报,返回申报 id(失败返回 0)。</summary>
    private static async Task<int> SubmitApplyAsync(SessionClient portal, int publicityId, string title, string? attachments = null)
    {
        var body = await portal.PostEnvelopeAsync("/api/portal/my/projects/applies", new
        {
            publicityId,
            title,
            digest = $"{title}-说明",
            attachments,
        });
        return body.Success ? body.Data.GetInt32() : 0;
    }

    private static async Task<JsonElement> FindMyApplyAsync(SessionClient portal, string title)
    {
        var body = await portal.GetEnvelopeAsync("/api/portal/my/projects/applies?page=1&pageSize=50");
        Assert.True(body.Success, body.Message);
        foreach (var item in body.Data.GetProperty("items").EnumerateArray())
        {
            if (item.GetProperty("title").GetString() == title)
            {
                return item;
            }
        }

        Assert.Fail($"我的申报中未找到:{title}");
        return default;
    }

    private async Task<(bool Success, string? Message)> ReviewApplyAsync(int applyId, bool approve, string? reason = null)
    {
        var admin = await fixture.AdminAsync();
        var body = await admin.PostEnvelopeAsync($"/api/portal-admin/project-applies/{applyId}/review", new { approve, reason });
        return (body.Success, body.Message);
    }

    /// <summary>门户发布供需信息,返回信息 id(失败返回 0)。</summary>
    private static async Task<int> PublishSupplyAsync(SessionClient portal, string title, string category = "Land", string? images = null)
    {
        var body = await portal.PostEnvelopeAsync("/api/portal/my/supply-demands", new
        {
            category,
            title,
            content = $"{title}的正文描述,长度占位超过十字,供需详情可见。",
            contactName = "供需联系人",
            contactPhone = "13801380006",
            images,
        });
        return body.Success ? body.Data.GetInt32() : 0;
    }

    private async Task<(bool Success, string? Message)> ReviewSupplyAsync(int id, bool approve, string? reason = null)
    {
        var admin = await fixture.AdminAsync();
        var body = await admin.PostEnvelopeAsync($"/api/portal-admin/supply-demands/{id}/review", new { approve, reason });
        return (body.Success, body.Message);
    }

    private static async Task<JsonElement> FindMySupplyAsync(SessionClient portal, string title)
    {
        var body = await portal.GetEnvelopeAsync("/api/portal/my/supply-demands?page=1&pageSize=50");
        Assert.True(body.Success, body.Message);
        foreach (var item in body.Data.GetProperty("items").EnumerateArray())
        {
            if (item.GetProperty("title").GetString() == title)
            {
                return item;
            }
        }

        Assert.Fail($"我的供需中未找到:{title}");
        return default;
    }

    // ---- 项目申报:提交与撤回 ----

    [Fact]
    public async Task 申报提交_入库待审_管理端列表回显申报人与公示标题()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var publicityId = await CreatePublicityAsync($"申报宿主-{marker}");
        var portal = await PortalAsync();

        var applyId = await SubmitApplyAsync(portal, publicityId, $"申报甲-{marker}");
        Assert.True(applyId > 0, "申报提交失败");

        var mine = await FindMyApplyAsync(portal, $"申报甲-{marker}");
        Assert.Equal("Pending", mine.GetProperty("status").GetString());
        Assert.Equal($"申报宿主-{marker}", mine.GetProperty("publicityTitle").GetString());

        var admin = await fixture.AdminAsync();
        var list = await admin.GetEnvelopeAsync("/api/portal-admin/project-applies?page=1&pageSize=50");
        Assert.True(list.Success);
        var row = list.Data.GetProperty("items").EnumerateArray()
            .First(i => i.GetProperty("title").GetString() == $"申报甲-{marker}");
        Assert.Equal("Pending", row.GetProperty("status").GetString());
        Assert.Equal($"申报宿主-{marker}", row.GetProperty("publicityTitle").GetString());
        Assert.False(string.IsNullOrEmpty(row.GetProperty("loginName").GetString()));
    }

    [Fact]
    public async Task 申报提交_同一公示在途重复被拒_撤回后可重提()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var publicityId = await CreatePublicityAsync($"重复宿主-{marker}");
        var portal = await PortalAsync();

        Assert.True(await SubmitApplyAsync(portal, publicityId, $"申报首投-{marker}") > 0);
        var dup = await portal.PostEnvelopeAsync("/api/portal/my/projects/applies", new
        {
            publicityId,
            title = $"申报重投-{marker}",
        });
        Assert.False(dup.Success);
        Assert.Equal("该项目已有在途或已通过的申报", dup.Message);

        var first = await FindMyApplyAsync(portal, $"申报首投-{marker}");
        var withdraw = await portal.PostEnvelopeAsync($"/api/portal/my/projects/applies/{first.GetProperty("id").GetInt32()}/withdraw", new { });
        Assert.True(withdraw.Success, withdraw.Message);
        Assert.Equal("已撤回", withdraw.Message);

        // 撤回后额度释放:同公示可再次提交
        Assert.True(await SubmitApplyAsync(portal, publicityId, $"申报重投-{marker}") > 0);
    }

    [Fact]
    public async Task 申报撤回_仅审核中可撤_重复撤回被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var publicityId = await CreatePublicityAsync($"撤回宿主-{marker}");
        var portal = await PortalAsync();
        var applyId = await SubmitApplyAsync(portal, publicityId, $"申报撤回-{marker}");
        Assert.True(applyId > 0);

        var first = await portal.PostEnvelopeAsync($"/api/portal/my/projects/applies/{applyId}/withdraw", new { });
        Assert.True(first.Success, "首次撤回应成功");
        // 幂等防线:已撤回的单再撤,条件更新 0 行 → 业务文案
        var again = await portal.PostEnvelopeAsync($"/api/portal/my/projects/applies/{applyId}/withdraw", new { });
        Assert.False(again.Success);
        Assert.Equal("仅审核中的申报可撤回", again.Message);
    }

    [Fact]
    public async Task 申报撤回_不存在或他人单据同形404()
    {
        var portal = await PortalAsync();
        var res = await portal.PostJsonAsync("/api/portal/my/projects/applies/99999999/withdraw", new { });
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Fact]
    public async Task 申报提交_公示未开始已截止已结束三种窗口均被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var now = Infrastructure.BeijingClock.Now;

        var futureId = await CreatePublicityAsync($"未开始-{marker}", start: now.AddDays(30));
        var notOpen = await portal.PostEnvelopeAsync("/api/portal/my/projects/applies", new { publicityId = futureId, title = $"窗口甲-{marker}" });
        Assert.False(notOpen.Success);
        Assert.Equal("申报尚未开始", notOpen.Message);

        var pastId = await CreatePublicityAsync($"已截止-{marker}", end: now.AddDays(-30));
        var closed = await portal.PostEnvelopeAsync("/api/portal/my/projects/applies", new { publicityId = pastId, title = $"窗口乙-{marker}" });
        Assert.False(closed.Success);
        Assert.Equal("申报已截止", closed.Message);

        var archivedId = await CreatePublicityAsync($"已结束-{marker}");
        var admin = await fixture.AdminAsync();
        Assert.True((await admin.PostEnvelopeAsync($"/api/portal-admin/project-publicities/{archivedId}/toggle", new { })).Success);
        var archived = await portal.PostEnvelopeAsync("/api/portal/my/projects/applies", new { publicityId = archivedId, title = $"窗口丙-{marker}" });
        Assert.False(archived.Success);
        Assert.Equal("申报项目不存在或已结束", archived.Message);
    }

    [Fact]
    public async Task 申报提交_附件位只收文档_外链与超量均被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var publicityId = await CreatePublicityAsync($"附件宿主-{marker}");
        var portal = await PortalAsync();

        var badShape = await portal.PostEnvelopeAsync("/api/portal/my/projects/applies", new
        {
            publicityId,
            title = $"附件甲-{marker}",
            attachments = "https://evil.example.com/a.pdf",
        });
        Assert.False(badShape.Success);
        Assert.Equal("附件地址无效,请通过上传接口获取", badShape.Message);

        var tooMany = await portal.PostEnvelopeAsync("/api/portal/my/projects/applies", new
        {
            publicityId,
            title = $"附件乙-{marker}",
            attachments = string.Join(',', Enumerable.Repeat("/portal-files/docs/202609/0123456789abcdef0123456789abcdef.pdf", 7)),
        });
        Assert.False(tooMany.Success);
        Assert.Contains("附件最多", tooMany.Message);
    }

    // ---- 项目申报:管理端先审后显状态机 ----

    [Fact]
    public async Task 申报审核_驳回必填原因_不存在404()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var publicityId = await CreatePublicityAsync($"驳回宿主-{marker}");
        var portal = await PortalAsync();
        var applyId = await SubmitApplyAsync(portal, publicityId, $"申报驳回-{marker}");
        Assert.True(applyId > 0);

        var noReason = await ReviewApplyAsync(applyId, approve: false);
        Assert.False(noReason.Success);
        Assert.Equal("驳回必须填写原因", noReason.Message);

        var missing = await ReviewApplyAsync(99999999, approve: true);
        Assert.False(missing.Success);
        Assert.Equal("申报不存在", missing.Message);
    }

    [Fact]
    public async Task 申报审核_通过后我的申报回显通过_重复审核被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var publicityId = await CreatePublicityAsync($"通过宿主-{marker}");
        var portal = await PortalAsync();
        var applyId = await SubmitApplyAsync(portal, publicityId, $"申报通过-{marker}");
        Assert.True(applyId > 0);

        Assert.True((await ReviewApplyAsync(applyId, approve: true)).Success);

        var mine = await FindMyApplyAsync(portal, $"申报通过-{marker}");
        Assert.Equal("Approved", mine.GetProperty("status").GetString());

        // 先审后显状态机:已通过的单不可再审(验收依据不得被翻动)
        var again = await ReviewApplyAsync(applyId, approve: true);
        Assert.False(again.Success);
        Assert.Equal("申报已通过,不可重复审核", again.Message);
    }

    [Fact]
    public async Task 申报审核_驳回原因回传申报人_同结论重复幂等_再通过可达()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var publicityId = await CreatePublicityAsync($"驳回链宿主-{marker}");
        var portal = await PortalAsync();
        var applyId = await SubmitApplyAsync(portal, publicityId, $"申报驳回链-{marker}");
        Assert.True(applyId > 0);

        Assert.True((await ReviewApplyAsync(applyId, approve: false, reason: "材料不全")).Success);
        var rejected = await FindMyApplyAsync(portal, $"申报驳回链-{marker}");
        Assert.Equal("Rejected", rejected.GetProperty("status").GetString());
        Assert.Equal("材料不全", rejected.GetProperty("rejectReason").GetString());

        // 同单二审:已驳回的单再驳一次,同结论幂等(状态保持驳回)
        var reReject = await ReviewApplyAsync(applyId, approve: false, reason: "材料不全");
        Assert.True(reReject.Success, reReject.Message);

        // 驳回 → 通过:补件后的合法状态机边
        Assert.True((await ReviewApplyAsync(applyId, approve: true)).Success);
        var approved = await FindMyApplyAsync(portal, $"申报驳回链-{marker}");
        Assert.Equal("Approved", approved.GetProperty("status").GetString());
    }

    [Fact]
    public async Task 申报审核_撤回单不可再审()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var publicityId = await CreatePublicityAsync($"撤审宿主-{marker}");
        var portal = await PortalAsync();
        var applyId = await SubmitApplyAsync(portal, publicityId, $"申报撤审-{marker}");
        Assert.True(applyId > 0);
        Assert.True((await portal.PostEnvelopeAsync($"/api/portal/my/projects/applies/{applyId}/withdraw", new { })).Success);

        var review = await ReviewApplyAsync(applyId, approve: true);
        Assert.False(review.Success);
        Assert.Equal("申报已撤回,不可审核", review.Message);
    }

    [Fact]
    public async Task 申报审核列表_待审核置顶且状态过滤生效()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var pendingId = await CreatePublicityAsync($"队列在审-{marker}");
        var approvedId = await CreatePublicityAsync($"队列已过-{marker}");
        var pendingTitle = $"队列申报待审-{marker}";
        var approvedTitle = $"队列申报已过-{marker}";
        Assert.True(await SubmitApplyAsync(portal, pendingId, pendingTitle) > 0);
        var approvedApplyId = await SubmitApplyAsync(portal, approvedId, approvedTitle);
        Assert.True(approvedApplyId > 0);
        Assert.True((await ReviewApplyAsync(approvedApplyId, approve: true)).Success);

        var admin = await fixture.AdminAsync();
        var list = await admin.GetEnvelopeAsync("/api/portal-admin/project-applies?page=1&pageSize=50");
        Assert.True(list.Success);
        var titles = list.Data.GetProperty("items").EnumerateArray()
            .Select(i => i.GetProperty("title").GetString()).ToList();
        // 待审核置顶:同一页内待审申报必须排在已通过申报之前
        Assert.True(titles.IndexOf(pendingTitle) < titles.IndexOf(approvedTitle),
            $"待审核应置顶:待审序={titles.IndexOf(pendingTitle)},已过序={titles.IndexOf(approvedTitle)}");

        var onlyPending = await admin.GetEnvelopeAsync(
            "/api/portal-admin/project-applies?page=1&pageSize=50&status=Pending");
        Assert.True(onlyPending.Success);
        var pendingTitles = onlyPending.Data.GetProperty("items").EnumerateArray()
            .Select(i => i.GetProperty("title").GetString()).ToList();
        Assert.Contains(pendingTitle, pendingTitles);
        Assert.DoesNotContain(approvedTitle, pendingTitles);
    }

    // ---- 项目验收 ----

    [Fact]
    public async Task 验收录入_仅通过申报可录入_申报不存在被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var admin = await fixture.AdminAsync();

        var missing = await admin.PostEnvelopeAsync("/api/portal-admin/project-acceptances", new
        {
            applyId = 99999999,
            digest = "验收结论",
        });
        Assert.False(missing.Success);
        Assert.Equal("申报不存在", missing.Message);

        var publicityId = await CreatePublicityAsync($"验收门禁宿主-{marker}");
        var applyId = await SubmitApplyAsync(portal, publicityId, $"申报验收门禁-{marker}");
        Assert.True(applyId > 0);
        var notApproved = await admin.PostEnvelopeAsync("/api/portal-admin/project-acceptances", new
        {
            applyId,
            digest = "验收结论",
        });
        Assert.False(notApproved.Success);
        Assert.Equal("仅审核通过的申报可录入验收", notApproved.Message);
    }

    [Fact]
    public async Task 验收录入_通过后门户双向回显_重复录入被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var publicityId = await CreatePublicityAsync($"验收宿主-{marker}");
        var applyId = await SubmitApplyAsync(portal, publicityId, $"申报验收-{marker}");
        Assert.True(applyId > 0);
        Assert.True((await ReviewApplyAsync(applyId, approve: true)).Success);

        var admin = await fixture.AdminAsync();
        var created = await admin.PostEnvelopeAsync("/api/portal-admin/project-acceptances", new
        {
            applyId,
            digest = $"验收结论-{marker}",
            passed = true,
        });
        Assert.True(created.Success, created.Message);

        // 门户侧:我的申报带验收摘要,我的验收列表含申报与公示标题
        var mine = await FindMyApplyAsync(portal, $"申报验收-{marker}");
        Assert.Equal($"验收结论-{marker}", mine.GetProperty("acceptanceDigest").GetString());
        Assert.True(mine.GetProperty("acceptancePassed").GetBoolean());

        var myAcceptances = await portal.GetEnvelopeAsync("/api/portal/my/projects/acceptances");
        Assert.True(myAcceptances.Success);
        Assert.Contains(myAcceptances.Data.EnumerateArray(),
            a => a.GetProperty("digest").GetString() == $"验收结论-{marker}"
                && a.GetProperty("publicityTitle").GetString() == $"验收宿主-{marker}");

        // 一申报仅一条验收:重复录入业务文案拒绝
        var duplicated = await admin.PostEnvelopeAsync("/api/portal-admin/project-acceptances", new
        {
            applyId,
            digest = "第二次验收",
        });
        Assert.False(duplicated.Success);
        Assert.Equal("该申报已录入过验收", duplicated.Message);
    }

    [Fact]
    public async Task 验收列表_管理端回显申报标题与申报人()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var publicityId = await CreatePublicityAsync($"验收列表宿主-{marker}");
        var applyId = await SubmitApplyAsync(portal, publicityId, $"申报验收列表-{marker}");
        Assert.True(applyId > 0);
        Assert.True((await ReviewApplyAsync(applyId, approve: true)).Success);
        var admin = await fixture.AdminAsync();
        Assert.True((await admin.PostEnvelopeAsync("/api/portal-admin/project-acceptances", new
        {
            applyId,
            digest = $"列表验收-{marker}",
            passed = false,
        })).Success);

        var list = await admin.GetEnvelopeAsync("/api/portal-admin/project-acceptances?page=1&pageSize=50");
        Assert.True(list.Success);
        var row = list.Data.GetProperty("items").EnumerateArray()
            .First(i => i.GetProperty("digest").GetString() == $"列表验收-{marker}");
        Assert.Equal($"申报验收列表-{marker}", row.GetProperty("applyTitle").GetString());
        Assert.Equal(applyId, row.GetProperty("applyId").GetInt32());
        Assert.False(row.GetProperty("passed").GetBoolean());
        Assert.False(string.IsNullOrEmpty(row.GetProperty("loginName").GetString()));
    }

    // ---- 供需:发布与管理端先审后显 ----

    [Fact]
    public async Task 供需发布_入库即待审_公开面列表与详情均不可见()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var id = await PublishSupplyAsync(portal, $"待审土地-{marker}");
        Assert.True(id > 0, "供需发布失败");

        var mine = await FindMySupplyAsync(portal, $"待审土地-{marker}");
        Assert.Equal("PendingReview", mine.GetProperty("status").GetString());

        var publicList = await portal.GetEnvelopeAsync("/api/portal/supply-demands?page=1&pageSize=50");
        Assert.True(publicList.Success);
        Assert.DoesNotContain($"待审土地-{marker}", publicList.Data.GetProperty("items").GetRawText());

        var detail = await portal.GetAsync($"/api/portal/supply-demands/{id}");
        Assert.Equal(HttpStatusCode.NotFound, detail.StatusCode);
        Assert.Equal("信息不存在或已下架", (await detail.ReadEnvelopeAsync()).Message);
    }

    [Fact]
    public async Task 供需审核_驳回必填原因_不存在404()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var id = await PublishSupplyAsync(portal, $"驳回宿主-{marker}");
        Assert.True(id > 0);

        var noReason = await ReviewSupplyAsync(id, approve: false);
        Assert.False(noReason.Success);
        Assert.Equal("拒绝必须填写原因", noReason.Message);

        var missing = await ReviewSupplyAsync(99999999, approve: true);
        Assert.False(missing.Success);
        Assert.Equal("信息不存在", missing.Message);
    }

    [Fact]
    public async Task 供需审核_通过后公开可见_分类过滤生效()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var id = await PublishSupplyAsync(portal, $"已发土地-{marker}");

        Assert.True((await ReviewSupplyAsync(id, approve: true)).Success);

        var publicList = await portal.GetEnvelopeAsync("/api/portal/supply-demands?page=1&pageSize=50");
        Assert.True(publicList.Success);
        var row = publicList.Data.GetProperty("items").EnumerateArray()
            .FirstOrDefault(i => i.GetProperty("title").GetString() == $"已发土地-{marker}");
        Assert.False(row.ValueKind == JsonValueKind.Undefined, "审核通过的供需必须在公开列表可见");
        Assert.Equal("13801380006", row.GetProperty("contactPhone").GetString());

        var land = await portal.GetEnvelopeAsync("/api/portal/supply-demands?page=1&pageSize=50&category=Land");
        Assert.True(land.Success);
        Assert.Contains($"已发土地-{marker}", land.Data.GetProperty("items").GetRawText());
        var farmInput = await portal.GetEnvelopeAsync("/api/portal/supply-demands?page=1&pageSize=50&category=FarmInput");
        Assert.True(farmInput.Success);
        Assert.DoesNotContain($"已发土地-{marker}", farmInput.Data.GetProperty("items").GetRawText());
    }

    [Fact]
    public async Task 供需审核_驳回原因回传发布者_公开面持续不可见()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var id = await PublishSupplyAsync(portal, $"被驳土地-{marker}");

        Assert.True((await ReviewSupplyAsync(id, approve: false, reason: "描述不实")).Success);

        var myDetail = await portal.GetEnvelopeAsync($"/api/portal/my/supply-demands/{id}");
        Assert.True(myDetail.Success, myDetail.Message);
        Assert.Equal("Rejected", myDetail.Data.GetProperty("status").GetString());
        Assert.Equal("描述不实", myDetail.Data.GetProperty("rejectReason").GetString());

        var publicList = await portal.GetEnvelopeAsync("/api/portal/supply-demands?page=1&pageSize=50");
        Assert.DoesNotContain($"被驳土地-{marker}", publicList.Data.GetProperty("items").GetRawText());
    }

    [Fact]
    public async Task 供需审核_同结论重复审核幂等_状态不回退()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var id = await PublishSupplyAsync(portal, $"重复审-{marker}");
        Assert.True(id > 0);
        Assert.True((await ReviewSupplyAsync(id, approve: true)).Success);

        var again = await ReviewSupplyAsync(id, approve: true);
        Assert.True(again.Success, again.Message);

        var admin = await fixture.AdminAsync();
        var list = await admin.GetEnvelopeAsync("/api/portal-admin/supply-demands?page=1&pageSize=50&status=Published");
        Assert.True(list.Success);
        Assert.Contains(list.Data.GetProperty("items").EnumerateArray(),
            i => i.GetProperty("id").GetInt32() == id && i.GetProperty("status").GetString() == "Published");
    }

    [Fact]
    public async Task 供需管理列表_状态与分类过滤()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var landId = await PublishSupplyAsync(portal, $"过滤土地-{marker}");
        Assert.True(landId > 0);
        var farmId = await PublishSupplyAsync(portal, $"过滤农资-{marker}", category: "FarmInput");
        Assert.True(farmId > 0);
        Assert.True((await ReviewSupplyAsync(landId, approve: true)).Success);

        var admin = await fixture.AdminAsync();
        var published = await admin.GetEnvelopeAsync("/api/portal-admin/supply-demands?page=1&pageSize=50&status=Published");
        Assert.True(published.Success);
        var publishedRaw = published.Data.GetProperty("items").GetRawText();
        Assert.Contains($"过滤土地-{marker}", publishedRaw);
        Assert.DoesNotContain($"过滤农资-{marker}", publishedRaw);

        var pending = await admin.GetEnvelopeAsync("/api/portal-admin/supply-demands?page=1&pageSize=50&status=PendingReview");
        Assert.True(pending.Success);
        Assert.Contains($"过滤农资-{marker}", pending.Data.GetProperty("items").GetRawText());

        var byCategory = await admin.GetEnvelopeAsync("/api/portal-admin/supply-demands?page=1&pageSize=50&category=FarmInput");
        Assert.True(byCategory.Success);
        var byCategoryRaw = byCategory.Data.GetProperty("items").GetRawText();
        Assert.Contains($"过滤农资-{marker}", byCategoryRaw);
        Assert.DoesNotContain($"过滤土地-{marker}", byCategoryRaw);
    }

    // ---- 供需:发布者侧操作 ----

    [Fact]
    public async Task 供需撤销_首次生效_重复撤销幂等()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var id = await PublishSupplyAsync(portal, $"撤销甲-{marker}");
        Assert.True(id > 0);

        var first = await portal.PostEnvelopeAsync($"/api/portal/my/supply-demands/{id}/withdraw", new { });
        Assert.True(first.Success, first.Message);
        Assert.Equal("已撤销", first.Message);

        // 已撤销再撤:同形幂等成功,状态保持 Withdrawn
        var again = await portal.PostEnvelopeAsync($"/api/portal/my/supply-demands/{id}/withdraw", new { });
        Assert.True(again.Success, again.Message);
        var detail = await portal.GetEnvelopeAsync($"/api/portal/my/supply-demands/{id}");
        Assert.Equal("Withdrawn", detail.Data.GetProperty("status").GetString());
    }

    [Fact]
    public async Task 供需撤销修改删除_不存在同形404()
    {
        var portal = await PortalAsync();

        var withdraw = await portal.PostJsonAsync("/api/portal/my/supply-demands/99999999/withdraw", new { });
        Assert.Equal(HttpStatusCode.NotFound, withdraw.StatusCode);

        var update = await portal.PutJsonAsync("/api/portal/my/supply-demands/99999999", new
        {
            category = "Other",
            title = "不存在的修改",
            content = "长度占位超过十字的正文内容。",
            contactPhone = "13801380008",
        });
        Assert.Equal(HttpStatusCode.NotFound, update.StatusCode);

        var delete = await portal.DeleteAsync("/api/portal/my/supply-demands/99999999");
        Assert.Equal(HttpStatusCode.NotFound, delete.StatusCode);
    }

    [Fact]
    public async Task 供需修改_驳回后重投回待审并清空原因()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var id = await PublishSupplyAsync(portal, $"重投-{marker}");
        Assert.True(id > 0);
        await ReviewSupplyAsync(id, approve: false, reason: "图片模糊");

        var updated = await portal.PutEnvelopeAsync($"/api/portal/my/supply-demands/{id}", new
        {
            category = "Product",
            title = $"重投已改-{marker}",
            content = "修改后的正文描述,长度占位超过十字,重新进入审核。",
            contactName = "改后联系人",
            contactPhone = "13801380009",
        });
        Assert.True(updated.Success, updated.Message);
        Assert.Equal("已更新,重新进入审核队列", updated.Message);

        var detail = await portal.GetEnvelopeAsync($"/api/portal/my/supply-demands/{id}");
        Assert.Equal("PendingReview", detail.Data.GetProperty("status").GetString());
        Assert.True(detail.Data.GetProperty("rejectReason").ValueKind == System.Text.Json.JsonValueKind.Null,
            "重投后拒绝原因必须清空");
        Assert.Equal("Product", detail.Data.GetProperty("category").GetString());
    }

    [Fact]
    public async Task 供需修改_公开态一律被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var id = await PublishSupplyAsync(portal, $"禁改-{marker}");
        Assert.True(id > 0);
        await ReviewSupplyAsync(id, approve: true);

        var whilePublished = await portal.PutEnvelopeAsync($"/api/portal/my/supply-demands/{id}", new
        {
            category = "Other",
            title = $"禁改尝试-{marker}",
            content = "长度占位超过十字的正文内容,不应生效。",
            contactPhone = "13801380010",
        });
        Assert.False(whilePublished.Success);
        Assert.Equal("该状态不支持修改(已发布信息请先撤销,待审核信息请等待审核结果)", whilePublished.Message);
    }

    [Fact]
    public async Task 供需删除_非公开态物理删除_公开态被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();

        // 公开态:删除被拒
        var publishedId = await PublishSupplyAsync(portal, $"禁删-{marker}");
        Assert.True(publishedId > 0);
        await ReviewSupplyAsync(publishedId, approve: true);
        var denied = await portal.DeleteAsync($"/api/portal/my/supply-demands/{publishedId}");
        var deniedBody = await denied.ReadEnvelopeAsync();
        Assert.False(deniedBody.Success);
        Assert.Equal("该状态不支持删除(已发布信息请先撤销)", deniedBody.Message);

        // 撤销后(非公开态):物理删除成功,我的列表不再出现
        Assert.True((await portal.PostEnvelopeAsync($"/api/portal/my/supply-demands/{publishedId}/withdraw", new { })).Success);
        var removedId = await PublishSupplyAsync(portal, $"可删-{marker}");
        Assert.True(removedId > 0);
        Assert.True((await portal.PostEnvelopeAsync($"/api/portal/my/supply-demands/{removedId}/withdraw", new { })).Success);
        var removed = await portal.DeleteAsync($"/api/portal/my/supply-demands/{removedId}");
        Assert.True((await removed.ReadEnvelopeAsync()).Success);
        var mine = await portal.GetEnvelopeAsync("/api/portal/my/supply-demands?page=1&pageSize=50");
        Assert.True(mine.Success);
        Assert.DoesNotContain(mine.Data.GetProperty("items").EnumerateArray(), i => i.GetProperty("id").GetInt32() == removedId);
    }

    [Fact]
    public async Task 供需发布_图片位超量与非法地址被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();

        var tooMany = await portal.PostEnvelopeAsync("/api/portal/my/supply-demands", new
        {
            category = "Other",
            title = $"图超-{marker}",
            content = "长度占位超过十字的正文内容。",
            contactPhone = "13801380011",
            images = string.Join(',', Enumerable.Repeat("/portal-files/202609/0123456789abcdef0123456789abcdef.jpg", 7)),
        });
        Assert.False(tooMany.Success);
        Assert.Contains("图片最多", tooMany.Message);

        var external = await portal.PostEnvelopeAsync("/api/portal/my/supply-demands", new
        {
            category = "Other",
            title = $"图外-{marker}",
            content = "长度占位超过十字的正文内容。",
            contactPhone = "13801380011",
            images = "https://evil.example.com/a.jpg",
        });
        Assert.False(external.Success);
        Assert.Equal("图片地址无效,请通过上传接口获取", external.Message);
    }

    // ---- 留言(单一专家身份客户端:自答自读 + 管理端客服) ----

    private async Task<string> AppendMessageAsync(SessionClient portal, string content)
    {
        var body = await portal.PostEnvelopeAsync("/api/portal/my/messages", new { content });
        Assert.True(body.Success, body.Message);
        Assert.Equal("已发送", body.Message);
        return content;
    }

    private async Task<int> PortalUserIdAsync(SessionClient portal)
    {
        // 同进程同一门户用户:/api/portal/auth/me 挂门户写桶,缓存结果减少预算消耗
        if (portalUserId is { } id)
        {
            return id;
        }

        var me = await portal.GetEnvelopeAsync("/api/portal/auth/me");
        Assert.True(me.Success, me.Message);
        portalUserId = me.Data.GetProperty("id").GetInt32();
        return portalUserId.Value;
    }

    [Fact]
    public async Task 专家端_线程队列含未读计数与最后动态()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var content = await AppendMessageAsync(portal, $"咨询队列-{marker}");
        var portalUserId = await PortalUserIdAsync(portal);

        var threads = await portal.GetEnvelopeAsync("/api/portal/expert/messages/threads");
        Assert.True(threads.Success, threads.Message);
        var row = threads.Data.EnumerateArray().FirstOrDefault(t => t.GetProperty("userId").GetInt32() == portalUserId);
        Assert.False(row.ValueKind == System.Text.Json.JsonValueKind.Undefined, "咨询人线程必须出现在专家队列");
        Assert.True(row.GetProperty("unreadCount").GetInt32() >= 1, "未读数应计入咨询人未处理消息");
        Assert.Equal(content, row.GetProperty("lastContent").GetString());
        // 专家视角不含咨询人手机号等联系方式(方案 §五-⑥)
        Assert.False(row.TryGetProperty("mobilePhone", out _), "专家线程队列不得携带咨询人手机号");
    }

    [Fact]
    public async Task 专家端_单线程详情按序回显()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var content = await AppendMessageAsync(portal, $"咨询详情-{marker}");
        var portalUserId = await PortalUserIdAsync(portal);

        var thread = await portal.GetEnvelopeAsync($"/api/portal/expert/messages/{portalUserId}");
        Assert.True(thread.Success, thread.Message);
        Assert.Contains(thread.Data.EnumerateArray(), m => m.GetProperty("content").GetString() == content);
    }

    [Fact]
    public async Task 专家回复_落库到线程且发送人为专家_咨询人不存在404()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var portalUserId = await PortalUserIdAsync(portal);

        var reply = await portal.PostEnvelopeAsync($"/api/portal/expert/messages/{portalUserId}", new
        {
            content = $"专家答复-{marker}",
        });
        Assert.True(reply.Success, reply.Message);
        Assert.Equal("已回复", reply.Message);

        var thread = await portal.GetEnvelopeAsync("/api/portal/my/messages");
        Assert.True(thread.Success);
        var row = thread.Data.EnumerateArray().FirstOrDefault(m => m.GetProperty("content").GetString() == $"专家答复-{marker}");
        Assert.False(row.ValueKind == System.Text.Json.JsonValueKind.Undefined, "专家回复必须落库到线程");
        Assert.Equal("Expert", row.GetProperty("sender").GetString());

        var missing = await portal.PostJsonAsync("/api/portal/expert/messages/99999999", new { content = "无人接收" });
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal("咨询人不存在", (await missing.ReadEnvelopeAsync()).Message);
    }

    [Fact]
    public async Task 我的留言_追加后线程按时间序回读()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var content = await AppendMessageAsync(portal, $"咨询甲-{marker}");

        var thread = await portal.GetEnvelopeAsync("/api/portal/my/messages");
        Assert.True(thread.Success, thread.Message);
        var row = thread.Data.EnumerateArray().FirstOrDefault(m => m.GetProperty("content").GetString() == content);
        Assert.False(row.ValueKind == System.Text.Json.JsonValueKind.Undefined, "追加的留言必须出现在我的线程里");
        Assert.Equal("User", row.GetProperty("sender").GetString());
    }

    [Fact]
    public async Task 管理端留言_未读队列_打开线程即回执_客服回复用户可见()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var portalUserId = await PortalUserIdAsync(portal);
        var content = await AppendMessageAsync(portal, $"咨询客服-{marker}");
        var admin = await fixture.AdminAsync();

        var queue = await admin.GetEnvelopeAsync("/api/portal-admin/messages/threads?unreadOnly=true");
        Assert.True(queue.Success, queue.Message);
        Assert.Contains(queue.Data.EnumerateArray(), t => t.GetProperty("userId").GetInt32() == portalUserId);

        var thread = await admin.GetEnvelopeAsync($"/api/portal-admin/messages/{portalUserId}");
        Assert.True(thread.Success);
        Assert.Contains(thread.Data.EnumerateArray(), m => m.GetProperty("content").GetString() == content);

        // 打开即回执:未读队列不再包含该咨询人
        var after = await admin.GetEnvelopeAsync("/api/portal-admin/messages/threads?unreadOnly=true");
        Assert.True(after.Success);
        Assert.DoesNotContain(after.Data.EnumerateArray(), t => t.GetProperty("userId").GetInt32() == portalUserId);

        // 客服回复 → 用户线程可见(Staff 发送人)
        var reply = await admin.PostEnvelopeAsync($"/api/portal-admin/messages/{portalUserId}", new
        {
            content = $"客服答复-{marker}",
        });
        Assert.True(reply.Success, reply.Message);
        Assert.Equal("已回复", reply.Message);
        var myThread = await portal.GetEnvelopeAsync("/api/portal/my/messages");
        Assert.True(myThread.Success);
        var staffRow = myThread.Data.EnumerateArray().FirstOrDefault(m => m.GetProperty("content").GetString() == $"客服答复-{marker}");
        Assert.False(staffRow.ValueKind == System.Text.Json.JsonValueKind.Undefined, "客服回复必须回传到咨询人线程");
        Assert.Equal("Staff", staffRow.GetProperty("sender").GetString());

        // 管理端回复不存在的咨询人 → 404
        var missing = await admin.PostJsonAsync("/api/portal-admin/messages/99999999", new { content = "无人接收" });
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal("咨询人不存在", (await missing.ReadEnvelopeAsync()).Message);
    }

    // ---- 文档附件 ----

    private static readonly byte[] PdfBytes = "%PDF-1.7\n1 0 obj\n"u8.ToArray();

    private static MultipartFormDataContent PdfForm(byte[] bytes, string fileName = "材料.pdf") => new()
    {
        { new ByteArrayContent(bytes) { Headers = { ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/pdf") } }, "file", fileName },
    };

    private async Task DeleteUploadedFileAsync(ServerFixture fixture, string url)
    {
        // 落盘文件是测试副产物:物理根经 PortalFilesPath 解析(H-2 起与 Program.cs 落盘同口径,
        // 默认 ContentRootPath/portal-files),按 URL 剥去 /portal-files 前缀映射到根下清理
        var env = fixture.Factory.Services.GetRequiredService<IWebHostEnvironment>();
        var config = fixture.Factory.Services.GetRequiredService<IConfiguration>();
        var root = PortalFilesPath.ResolveRoot(config[PortalFilesPath.ConfigKey], env.ContentRootPath);
        var underRoot = url[PortalFilesPath.UrlPrefix.Length..].TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
        var path = Path.Combine(root, underRoot);
        if (File.Exists(path))
        {
            File.Delete(path);
        }
    }

    [Fact]
    public async Task 文档上传_成功即登记归属与字节数_超限与类型闸()
    {
        var portal = await PortalAsync();
        var portalUserId = await PortalUserIdAsync(portal);
        var ct = TestContext.Current.CancellationToken;
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();

        using var ok = await portal.PostMultipartAsync("/api/portal/attachments/documents", PdfForm(PdfBytes));
        var body = await ok.ReadEnvelopeAsync();
        Assert.True(body.Success, body.Message);
        var url = body.Data.GetProperty("url").GetString()!;
        try
        {
            Assert.StartsWith("/portal-files/docs/", url);
            var row = await db.PortalDocFiles.AsNoTracking().SingleAsync(f => f.Url == url, ct);
            Assert.Equal(portalUserId, row.OwnerUserId);
            Assert.Equal(PdfBytes.Length, row.SizeBytes);
            Assert.Equal(PortalDocFileState.Completed, row.State);
            Assert.Null(row.TempPath);
        }
        finally
        {
            await db.PortalDocFiles.Where(f => f.Url == url).ExecuteDeleteAsync(ct);
            await DeleteUploadedFileAsync(fixture, url);
        }

        var oversized = new byte[10 * 1024 * 1024 + 1];
        using var tooBig = await portal.PostMultipartAsync("/api/portal/attachments/documents", PdfForm(oversized));
        Assert.Equal(HttpStatusCode.BadRequest, tooBig.StatusCode);
        Assert.Contains("文件不能超过 10MB", (await tooBig.ReadEnvelopeAsync()).Message);

        using var wrongSlot = await portal.PostMultipartAsync("/api/portal/attachments", PdfForm(PdfBytes));
        Assert.Equal(HttpStatusCode.BadRequest, wrongSlot.StatusCode);
        Assert.Equal("不支持的文件类型,仅支持 jpeg/jpg/png/webp 格式", (await wrongSlot.ReadEnvelopeAsync()).Message);
    }

    [Fact]
    public async Task 文档配额_顶满一百兆后再传被拒()
    {
        var portal = await PortalAsync();
        var portalUserId = await PortalUserIdAsync(portal);
        var ct = TestContext.Current.CancellationToken;
        var quotaUrl = $"/portal-files/docs/202601/{Guid.NewGuid():N}.pdf";
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        try
        {
            db.PortalDocFiles.Add(new PortalDocFile
            {
                Url = quotaUrl,
                OwnerUserId = portalUserId,
                SizeBytes = 100L * 1024 * 1024,
                CreateTime = BeijingClock.Now,
                State = PortalDocFileState.Completed,
            });
            await db.SaveChangesAsync(ct);

            using var res = await portal.PostMultipartAsync("/api/portal/attachments/documents", PdfForm(PdfBytes));
            Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
            Assert.Contains("存储空间不足", (await res.ReadEnvelopeAsync()).Message);
        }
        finally
        {
            await db.PortalDocFiles.Where(f => f.Url == quotaUrl).ExecuteDeleteAsync(ct);
        }
    }

    [Fact]
    public async Task 文档配额_并发上传只成一份且用量不超限()
    {
        var portal = await PortalAsync();
        var portalUserId = await PortalUserIdAsync(portal);
        var ct = TestContext.Current.CancellationToken;
        const long quota = 100L * 1024 * 1024;
        var quotaUrl = $"/portal-files/docs/202601/{Guid.NewGuid():N}.pdf";
        // 每份低于单文件上限，剩余额度只够一份。
        var bytes = new byte[4 * 1024 * 1024];
        "%PDF-1.7"u8.CopyTo(bytes);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var userFiles = db.PortalDocFiles.Where(f => f.OwnerUserId == portalUserId);
        var existingBytes = await userFiles.SumAsync(f => f.SizeBytes, ct);
        var uploadedUrls = new List<string>();
        try
        {
            db.PortalDocFiles.Add(new PortalDocFile
            {
                Url = quotaUrl,
                OwnerUserId = portalUserId,
                SizeBytes = quota - existingBytes - bytes.Length,
                CreateTime = BeijingClock.Now,
                State = PortalDocFileState.Completed,
            });
            await db.SaveChangesAsync(ct);

            using var a = new HttpRequestMessage(HttpMethod.Post, "/api/portal/attachments/documents")
            {
                Content = PdfForm(bytes, "并发A.pdf"),
            };
            using var b = new HttpRequestMessage(HttpMethod.Post, "/api/portal/attachments/documents")
            {
                Content = PdfForm(bytes, "并发B.pdf"),
            };
            var responses = await Task.WhenAll(portal.SendAsync(a), portal.SendAsync(b));
            using var first = responses[0];
            using var second = responses[1];
            var envelopes = await Task.WhenAll(first.ReadEnvelopeAsync(), second.ReadEnvelopeAsync());
            uploadedUrls.AddRange(envelopes.Where(r => r.Success).Select(r => r.Data.GetProperty("url").GetString()!));

            var okUrl = Assert.Single(uploadedUrls);
            Assert.Contains("存储空间不足", Assert.Single(envelopes, r => !r.Success).Message);
            Assert.Equal(quota, await userFiles.SumAsync(f => f.SizeBytes, ct));

            var okRow = await userFiles.AsNoTracking().SingleAsync(f => f.Url == okUrl, ct);
            Assert.Equal(PortalDocFileState.Completed, okRow.State);
            Assert.False(await userFiles.AnyAsync(f => f.State == PortalDocFileState.Reserved, ct));
            using var download = await portal.GetAsync(okUrl);
            Assert.Equal(HttpStatusCode.OK, download.StatusCode);
        }
        finally
        {
            foreach (var url in uploadedUrls)
            {
                await DeleteUploadedFileAsync(fixture, url);
            }

            await db.PortalDocFiles.Where(f => f.Url == quotaUrl || uploadedUrls.Contains(f.Url))
                .ExecuteDeleteAsync(ct);
        }
    }

    [Fact]
    public async Task 上传签名无效_不创建预留行或暂存文件()
    {
        var portal = await PortalAsync();
        var portalUserId = await PortalUserIdAsync(portal);

        var env = fixture.Factory.Services.GetRequiredService<IWebHostEnvironment>();
        var config = fixture.Factory.Services.GetRequiredService<IConfiguration>();
        var root = PortalFilesPath.ResolveRoot(config[PortalFilesPath.ConfigKey], env.ContentRootPath);
        var stagingRoot = PortalFilesPath.ResolveStagingRoot(root);

        var before = await CountAsync(portalUserId, PortalDocFileState.Reserved);
        var filesBefore = Directory.Exists(stagingRoot)
            ? Directory.GetFiles(stagingRoot).Length
            : 0;

        // magic number 不符:在预留之前就被廉价闸拦下,不产生预留行也不落暂存
        var fake = new MultipartFormDataContent
        {
            { new ByteArrayContent("这不是 PDF"u8.ToArray())
                { Headers = { ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/pdf") } },
              "file", "伪造.pdf" },
        };
        var res = await portal.PostMultipartAsync("/api/portal/attachments/documents", fake);
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("文件内容与声明的类型不符", (await res.ReadEnvelopeAsync()).Message);

        Assert.Equal(before, await CountAsync(portalUserId, PortalDocFileState.Reserved));
        var filesAfter = Directory.Exists(stagingRoot) ? Directory.GetFiles(stagingRoot).Length : 0;
        Assert.Equal(filesBefore, filesAfter);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task 上传预留回收_只删除仍未确认的文件(bool uploadCompleted)
    {
        var portal = await PortalAsync();
        var ownerId = await PortalUserIdAsync(portal);
        var ct = TestContext.Current.CancellationToken;
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var root = Path.Combine(Path.GetTempPath(), $"xs-upload-{Guid.NewGuid():N}");
        var stagingRoot = PortalFilesPath.ResolveStagingRoot(root);
        var relativePath = $"docs/202601/{Path.GetFileName(root)}.pdf";
        var finalPath = Path.Combine(root, relativePath);
        var tempPath = Path.Combine(stagingRoot, "attachment.pdf.uploading");
        var row = new PortalDocFile
        {
            Url = $"{PortalFilesPath.UrlPrefix}/{relativePath}",
            OwnerUserId = ownerId,
            SizeBytes = PdfBytes.Length,
            CreateTime = BeijingClock.Now.AddHours(-1),
            State = PortalDocFileState.Reserved,
            TempPath = Path.GetFileName(tempPath),
        };
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(finalPath)!);
            Directory.CreateDirectory(stagingRoot);
            await File.WriteAllBytesAsync(finalPath, PdfBytes, ct);
            await File.WriteAllBytesAsync(tempPath, PdfBytes, ct);
            db.PortalDocFiles.Add(row);
            await db.SaveChangesAsync(ct);

            // 模拟对账扫描得到预留 ID 后，上传端抢先确认。回收必须以锁内状态为准。
            var candidateId = await db.PortalDocFiles.Where(f => f.Id == row.Id && f.State == PortalDocFileState.Reserved)
                .Select(f => f.Id).SingleAsync(ct);
            if (uploadCompleted)
            {
                await db.PortalDocFiles.Where(f => f.Id == row.Id)
                    .ExecuteUpdateAsync(s => s.SetProperty(f => f.State, PortalDocFileState.Completed)
                        .SetProperty(f => f.TempPath, (string?)null), ct);
            }

            Assert.Equal(!uploadCompleted, await PortalUploadReservation.DiscardAsync(db, candidateId, root, ct));
            Assert.Equal(uploadCompleted, File.Exists(finalPath));
            Assert.Equal(uploadCompleted, await db.PortalDocFiles.AnyAsync(f => f.Id == row.Id, ct));
            if (!uploadCompleted)
            {
                Assert.False(File.Exists(tempPath));
            }
        }
        finally
        {
            await db.PortalDocFiles.Where(f => f.Id == row.Id).ExecuteDeleteAsync(ct);
            PortalUploadReservation.DeleteIfPresent(finalPath);
            PortalUploadReservation.DeleteIfPresent(tempPath);
            foreach (var directory in new[] { Path.GetDirectoryName(finalPath)!, Path.Combine(root, "docs"), root, stagingRoot })
            {
                if (Directory.Exists(directory))
                {
                    Directory.Delete(directory);
                }
            }
        }
    }

    /// <summary>统计某用户指定状态的登记行数(并发/回滚用例的断言基线)。</summary>
    private async Task<int> CountAsync(int ownerUserId, PortalDocFileState state)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        return await db.PortalDocFiles.CountAsync(f => f.OwnerUserId == ownerUserId && f.State == state);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task 龘_供需发布_并发抢最后一条额度且恢复撤回信息不能超额(bool withKey)
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var owner = await PortalUserIdAsync(portal);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var active = await db.PortalSupplyDemands.CountAsync(s => s.UserId == owner && s.Status != PortalSupplyStatus.Withdrawn);
        Assert.InRange(active, 0, 19);

        try
        {
            var withdrawn = SupplyRow(owner, $"withdrawn-{marker}", PortalSupplyStatus.Withdrawn);
            db.PortalSupplyDemands.Add(withdrawn);
            db.PortalSupplyDemands.AddRange(Enumerable.Range(0, 19 - active)
                .Select(i => SupplyRow(owner, $"fill-{i}-{marker}", PortalSupplyStatus.PendingReview)));
            await db.SaveChangesAsync();

            using var a = SupplyRequest(portal, $"post-a-{marker}", withKey ? Guid.NewGuid().ToString("N") : null);
            using var b = SupplyRequest(portal, $"post-b-{marker}", withKey ? Guid.NewGuid().ToString("N") : null);
            var responses = await Task.WhenAll(portal.SendAsync(a), portal.SendAsync(b));
            using var first = responses[0];
            using var second = responses[1];
            var envelopes = await Task.WhenAll(first.ReadEnvelopeAsync(), second.ReadEnvelopeAsync());
            Assert.Single(envelopes, r => r.Success);
            Assert.Contains("在途信息已达上限", Assert.Single(envelopes, r => !r.Success).Message);
            Assert.Equal(20, await db.PortalSupplyDemands.CountAsync(s => s.UserId == owner && s.Status != PortalSupplyStatus.Withdrawn));

            var retry = await portal.PutEnvelopeAsync(
                $"/api/portal/my/supply-demands/{withdrawn.Id}", SupplyBody($"resubmit-{marker}"));
            Assert.False(retry.Success);
            Assert.Contains("在途信息已达上限", retry.Message);
            var review = await ReviewSupplyAsync(withdrawn.Id, approve: true);
            Assert.False(review.Success);
            Assert.Contains("在途信息已达上限", review.Message);
            Assert.Equal(PortalSupplyStatus.Withdrawn, await db.PortalSupplyDemands.AsNoTracking()
                .Where(s => s.Id == withdrawn.Id).Select(s => s.Status).SingleAsync());
        }
        finally
        {
            await db.PortalSupplyDemands.Where(row => row.UserId == owner && row.Title!.EndsWith(marker))
                .ExecuteDeleteAsync();
        }
    }

    [Fact]
    public async Task 供需发布_丢弃首次响应后同键重试返回原记录()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var owner = await PortalUserIdAsync(portal);
        var title = $"response-lost-{marker}";
        var key = Guid.NewGuid().ToString("N");
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        try
        {
            using (var first = SupplyRequest(portal, title, key))
            using (var dropped = await portal.SendAsync(first))
                Assert.Equal(HttpStatusCode.OK, dropped.StatusCode);

            // 模拟客户端没有拿到可用业务结果，客户端不知道原记录 ID。
            var rowId = await db.PortalSupplyDemands.Where(row => row.UserId == owner && row.Title == title)
                .Select(row => row.Id).SingleAsync();
            using var retry = SupplyRequest(portal, title, key);
            using var response = await portal.SendAsync(retry);
            Assert.Equal("true", Assert.Single(response.Headers.GetValues("X-Idempotent-Replay")));
            Assert.Equal(rowId, (await response.ReadEnvelopeAsync()).Data.GetInt32());
            Assert.Equal(1, await db.PortalSupplyDemands.CountAsync(row => row.UserId == owner && row.Title == title));
        }
        finally
        {
            await db.PortalSupplyDemands.Where(row => row.UserId == owner && row.Title == title).ExecuteDeleteAsync();
            await db.IdempotencyRecords.Where(row => row.UserId == owner && row.Key == key).ExecuteDeleteAsync();
        }
    }

    [Fact]
    public async Task 供需发布_同键占位等待超时返回409_首请求回滚可立即重试()
    {
        var ct = TestContext.Current.CancellationToken;
        var marker = ScreenSeedHelpers.NewMarker();
        var title = $"claim-wait-{marker}";
        var key = Guid.NewGuid().ToString("N");
        const string route = "POST /api/portal/my/supply-demands";
        var portal = await PortalAsync();
        var owner = await PortalUserIdAsync(portal);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var svc = scope.ServiceProvider.GetRequiredService<IdempotencyService>();
        try
        {
            await using (var first = await svc.BeginAtomicAsync(ct))
            {
                Assert.True(await svc.TryClaimAsync(owner, route, key, "test-first", ct));
                using var concurrent = SupplyRequest(portal, title, key);
                using var response = await portal.SendAsync(concurrent)
                    .WaitAsync(TimeSpan.FromSeconds(12), ct);
                Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
                Assert.Equal("in-flight", Assert.Single(response.Headers.GetValues("X-Idempotent-Replay")));
                await first.RollbackAsync(ct);
            }

            using var retry = SupplyRequest(portal, title, key);
            using var completed = await portal.SendAsync(retry);
            Assert.True((await completed.ReadEnvelopeAsync()).Success);
            Assert.Equal(1, await db.PortalSupplyDemands.CountAsync(r => r.UserId == owner && r.Title == title, ct));
        }
        finally
        {
            await db.PortalSupplyDemands.Where(r => r.UserId == owner && r.Title == title)
                .ExecuteDeleteAsync(CancellationToken.None);
            await svc.ReleaseClaimAsync(owner, route, key, CancellationToken.None);
        }
    }

    [Fact]
    public async Task 供需发布_快照写入故障会回滚记录和占位()
    {
        const string key = "xs-test-p0-supply-snapshot-failure";
        var marker = ScreenSeedHelpers.NewMarker();
        var title = $"snapshot-failure-{marker}";
        var portal = await PortalAsync();
        var owner = await PortalUserIdAsync(portal);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        // 数据库只拒绝此测试键变为完成态，供需插入和占位写入会照常执行。
        await db.Database.ExecuteSqlRawAsync("""
            ALTER TABLE idempotency_records ADD CONSTRAINT test_p0_reject_supply_snapshot
            CHECK (key <> 'xs-test-p0-supply-snapshot-failure' OR status_code = 0) NOT VALID
            """);
        try
        {
            using var request = SupplyRequest(portal, title, key);
            using var response = await portal.SendAsync(request);
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
            Assert.False(await db.PortalSupplyDemands.AnyAsync(row => row.UserId == owner && row.Title == title));
            Assert.False(await db.IdempotencyRecords.AnyAsync(row => row.UserId == owner && row.Key == key));
        }
        finally
        {
            await db.Database.ExecuteSqlRawAsync("""
                ALTER TABLE idempotency_records DROP CONSTRAINT test_p0_reject_supply_snapshot
                """);
            await db.PortalSupplyDemands.Where(row => row.UserId == owner && row.Title == title).ExecuteDeleteAsync();
            await db.IdempotencyRecords.Where(row => row.UserId == owner && row.Key == key).ExecuteDeleteAsync();
        }
    }

    private static PortalSupplyDemand SupplyRow(int owner, string title, PortalSupplyStatus status) => new()
    {
        UserId = owner,
        Title = title,
        Content = "测试供需额度用的有效正文。",
        Category = PortalSupplyCategory.Other,
        ContactPhone = "13801380072",
        Status = status,
        CreateTime = BeijingClock.Now,
        UpdateTime = BeijingClock.Now,
    };

    private static object SupplyBody(string title) => new
    {
        category = "Other", title, content = "测试并发、重试与响应的有效供需正文。", contactPhone = "13801380072",
    };

    private static HttpRequestMessage SupplyRequest(SessionClient portal, string title, string? key)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/portal/my/supply-demands")
        {
            Content = new StringContent(JsonSerializer.Serialize(SupplyBody(title)), Encoding.UTF8, "application/json"),
        };
        if (key is not null)
            request.Headers.Add("Idempotency-Key", key);
        request.Headers.TryAddWithoutValidation("X-XSRF-TOKEN", portal.RawCookie("XSRF-REQUEST"));
        return request;
    }

    [Fact]
    public async Task 龘_供需发布_在途二十条封顶()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var portalUserId = await PortalUserIdAsync(portal);

        var inserted = new List<int>();
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            var now = Infrastructure.BeijingClock.Now;
            // 按当前在途数补齐到 20(其他供需用例发布的未撤回/未删除行也占额度)
            var current = await db.PortalSupplyDemands.CountAsync(s => s.UserId == portalUserId && s.Status != PortalSupplyStatus.Withdrawn);
            var need = Math.Max(0, 20 - current);
            for (var i = 0; i < need; i++)
            {
                var row = new PortalSupplyDemand
                {
                    UserId = portalUserId,
                    Category = PortalSupplyCategory.Other,
                    Title = $"在途占位{i}-{marker}",
                    Content = $"在途占位内容,长度占位超过十字,{marker}",
                    ContactPhone = "13801380012",
                    Status = PortalSupplyStatus.PendingReview,
                    CreateTime = now,
                    UpdateTime = now,
                };
                db.PortalSupplyDemands.Add(row);
            }

            await db.SaveChangesAsync();
            inserted.AddRange(await db.PortalSupplyDemands
                .Where(s => s.UserId == portalUserId && s.Title!.EndsWith(marker))
                .Select(s => s.Id)
                .ToListAsync());
        }

        try
        {
            var capped = await portal.PostEnvelopeAsync("/api/portal/my/supply-demands", new
            {
                category = "Other",
                title = $"顶格-{marker}",
                content = "长度占位超过十字的正文内容。",
                contactPhone = "13801380013",
            });
            Assert.False(capped.Success);
            Assert.Equal("在途信息已达上限(20 条),请先撤销部分后再发布", capped.Message);
        }
        finally
        {
            // 清理直插占位行,不污染同进程其他供需用例的在途额度
            await using var scope = fixture.Factory.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            await db.PortalSupplyDemands
                .Where(s => inserted.Contains(s.Id))
                .ExecuteDeleteAsync();
        }
    }

    [Fact]
    public async Task 龘_我的留言_单用户每日二十条封顶()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var portal = await PortalAsync();
        var portalUserId = await PortalUserIdAsync(portal);

        var inserted = new List<long>();
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            for (var i = 0; i < 20; i++)
            {
                var row = new PortalMessage
                {
                    UserId = portalUserId,
                    Sender = PortalMessageSender.User,
                    Content = $"灌水占位{i}-{marker}",
                    CreateTime = Infrastructure.BeijingClock.Now,
                };
                db.PortalMessages.Add(row);
            }

            await db.SaveChangesAsync();
            inserted.AddRange(db.PortalMessages
                .Where(m => m.UserId == portalUserId && m.Content!.EndsWith(marker))
                .Select(m => (long)m.Id));
        }

        try
        {
            var denied = await portal.PostEnvelopeAsync("/api/portal/my/messages", new { content = $"超额-{marker}" });
            Assert.False(denied.Success);
            Assert.Equal("今日留言已达上限(20 条),请明日再发", denied.Message);
        }
        finally
        {
            await using var scope = fixture.Factory.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            await db.PortalMessages
                .Where(m => inserted.Contains(m.Id))
                .ExecuteDeleteAsync();
        }
    }
}
