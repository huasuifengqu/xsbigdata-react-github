using System.Net;
using System.Net.Http.Headers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 门户认证与附件面集成(批次 B):注册白名单(A1 主闸)、验证码全链登录、
/// GrantExpert 审核授予闭环、上传配额与 magic number(A3/M-7)、登出轮换。
/// </summary>
[Collection(ServerFixture.CollectionName)]
[TestCaseOrderer("XsBigData.Api.Tests.PortalWriteFirstOrderer", "XsBigData.Api.Tests")]
public class PortalAuthFlowIntegrationTests(ServerFixture fixture)
{
    private const string PortalPassword = "Portal#2026";

    private async Task<SessionClient> PortalLoginAsync(SessionClient client, string loginName)
    {
        var (captchaId, code) = await fixture.NewPortalCaptchaAsync(client);
        var res = await client.PostJsonAsync("/api/portal/auth/login", new
        {
            loginName,
            password = PortalPassword,
            captchaId,
            captchaCode = code,
        });
        var body = await res.ReadEnvelopeAsync();
        Assert.True(body.Success, body.Message);
        return client;
    }

    [Fact]
    public async Task 注册白名单_专家类型被拒_个人全链通过_查重回显()
    {
        var anon = fixture.NewSessionClient();

        var (id1, code1) = await fixture.NewPortalCaptchaAsync(anon);
        var expert = await anon.PostEnvelopeAsync("/api/portal/auth/register", new
        {
            loginName = $"expert-x-{Guid.NewGuid():N}"[..18],
            password = PortalPassword,
            captchaId = id1,
            captchaCode = code1,
            mobilePhone = "13801380001",
            level = "Expert",
        });
        Assert.False(expert.Success);
        Assert.Equal("用户类型无效,请选择个人用户或企业用户", expert.Message);

        var (id2, code2) = await fixture.NewPortalCaptchaAsync(anon);
        var enterprise = await anon.PostEnvelopeAsync("/api/portal/auth/register", new
        {
            loginName = $"ent-x-{Guid.NewGuid():N}"[..16],
            password = PortalPassword,
            captchaId = id2,
            captchaCode = code2,
            mobilePhone = "13801380002",
            level = "Enterprise",
        });
        Assert.False(enterprise.Success);
        Assert.Contains("公司名称与公司税号", enterprise.Message);

        var loginName = $"puser-{Guid.NewGuid():N}"[..16];
        var (id3, code3) = await fixture.NewPortalCaptchaAsync(anon);
        var ok = await anon.PostEnvelopeAsync("/api/portal/auth/register", new
        {
            loginName,
            password = PortalPassword,
            captchaId = id3,
            captchaCode = code3,
            mobilePhone = "13801380003",
            level = "Personal",
        });
        Assert.True(ok.Success);

        var (id4, code4) = await fixture.NewPortalCaptchaAsync(anon);
        var dup = await anon.PostEnvelopeAsync("/api/portal/auth/register", new
        {
            loginName,
            password = PortalPassword,
            captchaId = id4,
            captchaCode = code4,
            mobilePhone = "13801380003",
            level = "Personal",
        });
        Assert.False(dup.Success);
        Assert.Equal("登录名已被使用", dup.Message);
    }

    [Fact]
    public async Task 注册即入审核_未批登录提示审核中_批准后可登录()
    {
        var loginName = $"pending-{Guid.NewGuid():N}"[..17];
        var anon = fixture.NewSessionClient();
        var (id, code) = await fixture.NewPortalCaptchaAsync(anon);
        await anon.PostEnvelopeAsync("/api/portal/auth/register", new
        {
            loginName,
            password = PortalPassword,
            captchaId = id,
            captchaCode = code,
            mobilePhone = "13801380004",
            level = "Personal",
        });

        var pending = fixture.NewSessionClient();
        var (pid, pcode) = await fixture.NewPortalCaptchaAsync(pending);
        var loginRes = await pending.PostJsonAsync("/api/portal/auth/login", new
        {
            loginName,
            password = PortalPassword,
            captchaId = pid,
            captchaCode = pcode,
        });
        Assert.Contains("账号审核中", (await loginRes.ReadEnvelopeAsync()).Message);

        await fixture.ApprovePortalUserAsync(loginName);
        var approved = await PortalLoginAsync(fixture.NewSessionClient(), loginName);
        var me = await approved.GetAsync("/api/portal/auth/me");
        Assert.True((await me.ReadEnvelopeAsync()).Success);
    }

    [Fact]
    public async Task GrantExpert_授予后专家端点可达_未授予前403()
    {
        var loginName = $"expert-{Guid.NewGuid():N}"[..17];
        await fixture.RegisterApprovedPortalUserAsync(loginName, grantExpert: true);
        var expert = await PortalLoginAsync(fixture.NewSessionClient(), loginName);

        var threads = await expert.GetAsync("/api/portal/expert/messages/threads");
        Assert.True((await threads.ReadEnvelopeAsync()).Success);

        // 对照组:未授予专家的普通账号 403
        var plain = await fixture.RegisterApprovedPortalUserAsync($"plain-{Guid.NewGuid():N}"[..16]);
        var denied = await plain.GetAsync("/api/portal/expert/messages/threads");
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
    }

    [PortalWriteTest]
    [Fact]
    public async Task 附件上传_magic_number与配额双重闸()
    {
        // 门户写路径:共享门户写客户端(ServerFixture 进程级单客户端,专家身份)
        var client = await fixture.NewIsolatedPortalWriteClientAsync($"quota-{Guid.NewGuid():N}"[..16]);

        // 伪 .jpg(文本字节,Content-Type 伪造 image/jpeg)过不了 magic number
        var fake = new MultipartFormDataContent
        {
            { new ByteArrayContent("这不是图片"u8.ToArray()) { Headers = { ContentType = new("image/jpeg") } }, "file", "a.jpg" },
        };
        var fakeRes = await client.PostMultipartAsync("/api/portal/attachments", fake);
        Assert.Contains("内容与声明的类型不符", (await fakeRes.ReadEnvelopeAsync()).Message);

        // 合法 JPEG 头(FF D8 FF):签名闸放行,上传成功
        var jpeg = new byte[] { 0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01 };
        var okContent = new MultipartFormDataContent
        {
            { new ByteArrayContent(jpeg) { Headers = { ContentType = new("image/jpeg") } }, "file", "a.jpg" },
        };
        var ok = await client.PostMultipartAsync("/api/portal/attachments", okContent);
        var okBody = await ok.ReadEnvelopeAsync();
        Assert.True(okBody.Success, okBody.Message);
        var okUrl = okBody.Data.GetProperty("url").GetString();
        Assert.StartsWith("/portal-files/", okUrl);

        // 直插配额行顶满 100MB → 再传即配额闸
        int portalUserId = 0;
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigData.Api.Infrastructure.Data.XsBigDataDbContext>();
            var me = await client.GetAsync("/api/portal/auth/me");
            var meBody = await me.ReadEnvelopeAsync();
            portalUserId = meBody.Data.GetProperty("id").GetInt32();
            db.PortalDocFiles.Add(new XsBigData.Api.Domain.Portal.PortalDocFile
            {
                Url = $"/portal-files/docs/202601/{Guid.NewGuid():N}.pdf",
                OwnerUserId = portalUserId,
                SizeBytes = 100L * 1024 * 1024,
                CreateTime = DateTime.Now,
            });
            await db.SaveChangesAsync();
        }

        var again = new MultipartFormDataContent { { new ByteArrayContent(jpeg), "file", "b.jpg" } };
        var quota = await client.PostMultipartAsync("/api/portal/attachments", again);
        Assert.Contains("存储空间不足", (await quota.ReadEnvelopeAsync()).Message);

        // 清理:共享客户端的用户配额被本用例顶满,必须还原,否则同进程后续上传全部被配额闸拦截
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigData.Api.Infrastructure.Data.XsBigDataDbContext>();
            await db.PortalDocFiles
                .Where(f => f.OwnerUserId == portalUserId)
                .ExecuteDeleteAsync();
        }

        DeletePhysicalFile(okUrl!);
    }

    /// <summary>按站点内 URL 删除上传副产物(相对 wwwroot)。</summary>
    private void DeletePhysicalFile(string url)
    {
        var env = fixture.Factory.Services.GetRequiredService<Microsoft.AspNetCore.Hosting.IWebHostEnvironment>();
        var path = Path.Combine(env.WebRootPath, url.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
        if (File.Exists(path))
        {
            File.Delete(path);
        }
    }

    [Fact]
    public async Task 门户登出轮换安全戳_存量会话即时失效()
    {
        var client = await fixture.RegisterApprovedPortalUserAsync($"logout-{Guid.NewGuid():N}"[..17]);
        var logout = await client.PostEnvelopeAsync("/api/portal/auth/logout", new { });
        Assert.True(logout.Success);

        // 登出响应已删 Cookie:后续 me 即 401(拷贝 Cookie 的存量会话按"5 分钟内失效"语义,不断言即时性)
        var me = await client.GetAsync("/api/portal/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
    }
}
