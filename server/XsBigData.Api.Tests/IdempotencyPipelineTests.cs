using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 幂等键端到端(真 HTTP 管线,挂载端点取 POST /api/users——管理端创建用户,JSON 体 + 信封回包):
/// 同键重提回放首次响应(不重复建账号,X-Idempotent-Replay: true)、同键换体 400、
/// 并发双发只建一份(键仲裁在服务端)、业务失败不落快照并释放占位(同键修正重提重新执行)、
/// 不带键照常执行(兼容旧客户端)。另有一条不经 HTTP 的仲裁对拍(占位拦第二发、释放即可重占)。
/// 身份:测试自建专属管理员(超级管理员角色),不用 admin——开发库的 admin 口令只在部署者手里。
/// 依赖本机可达的 PostgreSQL;库不可达时退化为空过,不误报(与 HostStartupSmokeTests 同口径)。
/// </summary>
public sealed class IdempotencyPipelineTests : IClassFixture<IdempotencyPipelineTests.Factory>
{
    public sealed class Factory : WebApplicationFactory<Program>;

    private readonly Factory _fx;

    public IdempotencyPipelineTests(Factory fx) => _fx = fx;

    /// <summary>登录自建管理员并完成 CSRF 引导,回一个带 cookie 的客户端与取好的令牌。</summary>
    private async Task<(HttpClient Client, string Xsrf, string Username)> LoginAsync()
    {
        var token = Guid.NewGuid().ToString("N")[..10];
        var username = $"idem-{token}";

        // 直种专属管理员(挂超管角色):库里的 admin 口令只有部署者知道,测试不依赖它
        using (var scope = _fx.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            var superAdmin = await db.Roles.FirstAsync(r => r.DataScopeAll);
            db.Users.Add(new User
            {
                Username = username,
                PasswordHash = PasswordHasher.Hash(ServerFixture.AdminPassword),
                DisplayName = "幂等管线测试",
                CreateTime = BeijingClock.Now,
                UserRoles = { new UserRole { RoleId = superAdmin.Id } },
            });
            await db.SaveChangesAsync();
        }

        // 自管 cookie 的显式客户端:UseCookies=false 关掉 handler 的容器管理,
        // Cookie 头全部由本测试手工回带(镜像浏览器行为,不经任何容器取舍)
        var httpHandler = new HttpClientHandler { UseCookies = false };
        var pipeline = new PipelineHandler(httpHandler) { InnerHandler = _fx.Server.CreateHandler() };
        var client = new HttpClient(pipeline) { BaseAddress = _fx.ClientOptions.BaseAddress };

        var login = await client.PostAsJsonAsync("/api/auth/login", new { username, password = ServerFixture.AdminPassword });
        var loginBody = await login.Content.ReadAsStringAsync();
        Assert.True(
            login.StatusCode == HttpStatusCode.OK && loginBody.Contains("\"success\":true"),
            $"登录失败({(int)login.StatusCode}):{loginBody}");

        // 会话与防伪 cookie 全部从响应 Set-Cookie 显式收集、随请求手工回带:
        // TestServer 管线里 CookieContainer 不参与转发,浏览器侧的自动携带这里必须自己兑现
        var cookies = CollectCookies(login);
        Assert.True(cookies.ContainsKey("XS.Auth"), "登录必须种下会话 cookie");

        // 关键顺序:先带上会话 cookie 再走 CSRF 引导——防伪令牌 purpose 绑定认证身份,
        // 匿名期签发的令牌对认证后的写请求必判无效
        client.DefaultRequestHeaders.TryAddWithoutValidation("Cookie",
            string.Join("; ", cookies.Select(kv => $"{kv.Key}={kv.Value}")));
        var boot = await client.GetAsync("/api/auth/csrf");
        Assert.Equal(HttpStatusCode.NoContent, boot.StatusCode);
        CollectCookies(boot, cookies);
        Assert.True(cookies.ContainsKey("XSRF-REQUEST"), "CSRF 引导必须签发 XSRF-REQUEST");
        Assert.True(cookies.ContainsKey("XSRF-TOKEN"), "CSRF 引导必须签发 XSRF-TOKEN");
        // 引导签发的防伪 cookie 补进默认 Cookie 头(会话已在头部,防伪令牌随后到齐)
        client.DefaultRequestHeaders.Remove("Cookie");
        client.DefaultRequestHeaders.TryAddWithoutValidation("Cookie",
            string.Join("; ", cookies.Select(kv => $"{kv.Key}={kv.Value}")));
        var xsrf = cookies["XSRF-REQUEST"];
        return (client, xsrf, username);
    }

    private static StringContent JsonBody(string username) =>
        new(
            $$"""{"username":"{{username}}","displayName":"幂等测试账号","password":"{{ServerFixture.AdminPassword}}","remark":""}""",
            Encoding.UTF8,
            "application/json");

    /// <summary>客户端管线:UseCookies=false 的 handler 在内,TestServer 请求处理器在外。</summary>
    private sealed class PipelineHandler(HttpMessageHandler server) : DelegatingHandler(server);

    private static HttpRequestMessage CreateUserRequest(string username, string? key, string xsrf)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, "/api/users") { Content = JsonBody(username) };
        if (key is not null) req.Headers.TryAddWithoutValidation("Idempotency-Key", key);
        req.Headers.TryAddWithoutValidation("X-XSRF-TOKEN", xsrf);
        return req;
    }

    /// <summary>从响应 Set-Cookie 收集 name=value(丢弃属性段);已有同名覆盖,模拟浏览器语义。</summary>
    private static Dictionary<string, string> CollectCookies(HttpResponseMessage response, Dictionary<string, string>? into = null)
    {
        var bag = into ?? [];
        foreach (var header in response.Headers.Where(h => h.Key.Equals("Set-Cookie", StringComparison.OrdinalIgnoreCase)))
            foreach (var raw in header.Value)
            {
                var pair = raw.Split(';')[0];
                var eq = pair.IndexOf('=');
                // 值保持 Set-Cookie 的转义形态:浏览器回发 cookie 与前端把 cookie 值放进
                // X-XSRF-TOKEN 头时都不做解码,服务端按原样比对
                if (eq > 0) bag[pair[..eq].Trim()] = pair[(eq + 1)..].Trim();
            }
        return bag;
    }

    private static bool IsReplay(HttpResponseMessage r) =>
        r.Headers.TryGetValues("X-Idempotent-Replay", out var values) && values.Contains("true");

    [Fact]
    public async Task 同键重提回放首次响应且不重复建账号()
    {
        if (!await DatabaseReachableAsync()) return;
        var (client, xsrf, operatorName) = await LoginAsync();
        var key = Guid.NewGuid().ToString();
        var target = $"{operatorName}-target";

        using (var first = CreateUserRequest(target, key, xsrf))
        using (var r1 = await client.SendAsync(first))
        {
            var body = await r1.Content.ReadAsStringAsync();
            Assert.True(r1.StatusCode == HttpStatusCode.OK,
                $"首提失败({(int)r1.StatusCode}):{body}");
            Assert.False(IsReplay(r1), "首提不得带回放标记");
        }

        // 同键重提(模拟弱网重进重提):状态码与体原样回放,且不产生第二个账号
        using (var retry = CreateUserRequest(target, key, xsrf))
        using (var r2 = await client.SendAsync(retry))
        {
            Assert.Equal(HttpStatusCode.OK, r2.StatusCode);
            Assert.True(IsReplay(r2), "重提应带回放标记 X-Idempotent-Replay: true");
        }

        using (var scope = _fx.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            Assert.Equal(1, await db.Users.CountAsync(u => u.Username == target));
        }
    }

    [Fact]
    public async Task 不带键照常执行_兼容旧客户端()
    {
        if (!await DatabaseReachableAsync()) return;
        var (client, xsrf, operatorName) = await LoginAsync();
        var target = $"{operatorName}-nokey";

        using (var r1 = CreateUserRequest(target, null, xsrf))
        using (var r2 = CreateUserRequest(target, null, xsrf))
        {
            // 同体重发两次都不带键:两次都真实执行(第二次业务拒绝"用户名已存在",但不回放)
            using var resp1 = await client.SendAsync(r1);
            using var resp2 = await client.SendAsync(r2);
            Assert.Equal(HttpStatusCode.OK, resp1.StatusCode);
            Assert.False(IsReplay(resp2), "不带键永远不该回放");
        }
    }

    [Fact]
    public async Task 并发双发只建一份()
    {
        if (!await DatabaseReachableAsync()) return;
        var (client, xsrf, operatorName) = await LoginAsync();
        var key = Guid.NewGuid().ToString();
        var target = $"{operatorName}-race";

        using var r1 = CreateUserRequest(target, key, xsrf);
        using var r2 = CreateUserRequest(target, key, xsrf);
        var both = await Task.WhenAll(client.SendAsync(r1), client.SendAsync(r2));
        // 无论仲裁把谁判成"首提/回放/409 在途",落库的账号必须恰好一个
        using (var scope = _fx.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            Assert.Equal(1, await db.Users.CountAsync(u => u.Username == target));
        }
        Assert.All(both, r => Assert.NotEqual(HttpStatusCode.InternalServerError, r.StatusCode));
    }

    [Fact]
    public async Task 同键换体回400()
    {
        if (!await DatabaseReachableAsync()) return;
        var (client, xsrf, operatorName) = await LoginAsync();
        var key = Guid.NewGuid().ToString();

        using (var first = CreateUserRequest($"{operatorName}-swap-a", key, xsrf))
        using (var r1 = await client.SendAsync(first))
        {
            Assert.Equal(HttpStatusCode.OK, r1.StatusCode);
        }

        // 同一枚键换一份请求体:复读被指纹判据拦下
        using (var second = new HttpRequestMessage(HttpMethod.Post, "/api/users")
        {
            Content = new StringContent(
                $$"""{"username":"{{operatorName}}-swap-b","displayName":"换了体","password":"{{ServerFixture.AdminPassword}}","remark":""}""",
                Encoding.UTF8, "application/json"),
        })
        {
            second.Headers.TryAddWithoutValidation("Idempotency-Key", key);
            second.Headers.TryAddWithoutValidation("X-XSRF-TOKEN", xsrf);
            using var r2 = await client.SendAsync(second);
            Assert.Equal(HttpStatusCode.BadRequest, r2.StatusCode);
            Assert.False(IsReplay(r2));
        }
    }

    [Fact]
    public async Task 业务失败释放占位_同键修正重提重新执行()
    {
        if (!await DatabaseReachableAsync()) return;
        var (client, xsrf, operatorName) = await LoginAsync();
        var key = Guid.NewGuid().ToString();
        // 先直建同名账号,让带键的首发落在"用户名已存在"业务拒绝上(200 + success=false)
        var taken = $"{operatorName}-taken";
        using (var scope = _fx.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            var superAdmin = await db.Roles.FirstAsync(r => r.DataScopeAll);
            db.Users.Add(new User
            {
                Username = taken,
                PasswordHash = PasswordHasher.Hash(ServerFixture.AdminPassword),
                DisplayName = "先占者",
                CreateTime = BeijingClock.Now,
                UserRoles = { new UserRole { RoleId = superAdmin.Id } },
            });
            await db.SaveChangesAsync();
        }

        using (var r1 = CreateUserRequest(taken, key, xsrf))
        using (var resp1 = await client.SendAsync(r1))
        {
            Assert.Equal(HttpStatusCode.OK, resp1.StatusCode);
            var body = await resp1.Content.ReadAsStringAsync();
            Assert.Contains("\"success\":false", body);
            Assert.False(IsReplay(resp1));
        }

        // 释放占位后的同键重提必须重新执行(仍是同一业务拒绝,而不是回放上一份失败响应)
        using (var r2 = CreateUserRequest(taken, key, xsrf))
        using (var resp2 = await client.SendAsync(r2))
        {
            Assert.Equal(HttpStatusCode.OK, resp2.StatusCode);
            Assert.False(IsReplay(resp2), "失败不落快照:同键重提必须重新执行");
            Assert.Contains("已存在", await resp2.Content.ReadAsStringAsync());
        }
    }

    [Fact]
    public async Task 服务层仲裁对拍_占位拦第二发_释放即可重占()
    {
        if (!await DatabaseReachableAsync()) return;
        using var scope = _fx.Services.CreateScope();
        var svc = scope.ServiceProvider.GetRequiredService<IdempotencyService>();
        var userId = 9_999_001;
        var route = "POST /api/__probe__";
        var key = Guid.NewGuid().ToString();

        Assert.True(await svc.TryClaimAsync(userId, route, key, "digest-a", CancellationToken.None));
        Assert.False(await svc.TryClaimAsync(userId, route, key, "digest-a", CancellationToken.None),
            "占位在,第二发必须被拦(端点异常档的即时重跑语义靠释放兑现)");
        await svc.ReleaseClaimAsync(userId, route, key, CancellationToken.None);
        Assert.True(await svc.TryClaimAsync(userId, route, key, "digest-a", CancellationToken.None));
    }

    private async Task<bool> DatabaseReachableAsync()
    {
        // 先走全局解析(显式连接串 → appsettings 端点 → Testcontainers 容器):
        // CI 无库但有 Docker 时,这一步会拉起一次性容器并注入 ConnectionStrings__Default,
        // 下方 fixture Host 随后构建即命中该连接串——此前该文件在无库 CI 上只会静默跳过
        if (!await PostgresTestDatabase.EnsureAvailableAsync())
        {
            return false;
        }

        try
        {
            using var scope = _fx.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            return await db.Database.CanConnectAsync();
        }
        catch
        {
            return false;
        }
    }
}
