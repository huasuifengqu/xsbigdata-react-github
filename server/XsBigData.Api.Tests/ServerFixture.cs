using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Altcha;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.PostgreSql;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 同一个集成测试集合共享 PostgreSQL 18 容器和应用 Host。Host 在启动时应用迁移和种子。
/// 各测试通过 NewSessionClient 使用独立 Cookie。该夹具必须能启动容器，
/// XSBIGDATA_TEST_PG 只覆盖 PostgresTestDatabase 的数据库解析流程。
/// </summary>
public sealed class ServerFixture : IAsyncLifetime
{
    /// <summary>满足 PasswordPolicy 的 bootstrap 管理员口令(15 位四类字符,不在词表、
    /// 不含登录账号、无 ≥4 连重复/顺序串;安全审查 H-1 后不得用 harvest# 前缀家族——
    /// DbSeeder 防呆会把公开示例/测试同族口令在启动期拦下。改密类用例的新口令见 <see cref="RotatedPassword"/>)。</summary>
    public const string AdminPassword = "Windsor$Mill2026x";

    /// <summary>改密/重置场景的新口令样本(与 AdminPassword 同规互异,覆盖「不得与旧密码相同」分支)。</summary>
    public const string RotatedPassword = "Orchard#Plough2026";

    public const string CollectionName = "server-integration";

    // Testcontainers 4.15.0 起无参构造已过时(CS0618),镜像改经构造参数传入(语义等价)
    private readonly PostgreSqlContainer container = new PostgreSqlBuilder(PostgresTestDatabase.DefaultImage)
        .Build();
    private DirectoryInfo? keyDirectory;

    public WebApplicationFactory<Program> Factory { get; private set; } = null!;

    /// <summary>容器连接串(直连断言用,如 xs:orig 语义测试自建 DbContext)。</summary>
    public string ConnectionString => container.GetConnectionString();

    public async ValueTask InitializeAsync()
    {
        await container.StartAsync();
        // 覆盖率批次 S3:Host 启动/种子之前按契约建 legacy_mirror 四表——启动种子里
        // LegacyMirrorEnsure 的幂等补列随即走"表存在"真实路径,治理端点(隔离/同步运维/数据质量)
        // 的测试可以读写实际的治理数据。未建表时会走空结果或不可用分支。
        await LegacyMirrorSeedHelpers.BootstrapAsync(container.GetConnectionString());
        var keys = Directory.CreateTempSubdirectory("xsb-api-test-keys-");
        keyDirectory = keys;
        Factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.ConfigureTestServices(services => services.AddDataProtection().PersistKeysToFileSystem(keys));
            b.UseSetting("ConnectionStrings:Default", container.GetConnectionString());
            b.UseSetting("XsBigData:BootstrapAdminPassword", AdminPassword);
            // 共享库中的桩渠道由用例手动派发；保留后台服务启动冒烟。
            b.UseSetting("Alerting:Notify:DispatchIntervalSeconds", "3600");
            // TestServer 全部请求同源 IP:portal-auth 档(默认 10/分/IP)会被用例自身的高密度
            // 打点(验证码+注册+登录)打满——测试工厂放宽为 500,prod 默认不受影响
            b.UseSetting("RateLimiting:PortalAuthPermitLimit", "500");
            // 同款:auth-login 档(默认 30/分/IP)被管理端登录/二步验证用例的高密度打点打满
            b.UseSetting("RateLimiting:AuthLoginPermitLimit", "500");
            // Argon2 降参(密码方案批次 1):生产默认档单次派生约 190ms,压到 8MiB/1 遍(约 5-10ms),
            // 仍走真实算法路径——参数钳位下限由 PasswordHasher.Configure 保证,串内自洽
            b.UseSetting("XsBigData:Argon2:MemoryKiB", "8192");
            b.UseSetting("XsBigData:Argon2:TimeCost", "1");
            // 启动期迁移走默认 true;生产降权/AllowedHosts/Forwarded 校验均在 Development 豁免
        });
        // 首次拉起即完成迁移+种子(管理员带 bootstrap 口令入库,可直接登录)
        _ = Factory.CreateClient();
    }

    public async ValueTask DisposeAsync()
    {
        await Factory.DisposeAsync();
        await container.DisposeAsync();
        keyDirectory?.Delete(recursive: true);
    }

    /// <summary>独立 Cookie 罐的会话客户端:HandleCookies=false,由 <see cref="SessionClient"/> 手工管罐。</summary>
    public SessionClient NewSessionClient()
    {
        var http = Factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
        return new SessionClient(http);
    }

    /// <summary>管理员登录的会话客户端(绝大多数用例的起手式)。</summary>
    public async Task<SessionClient> AdminClientAsync() =>
        await LoginAsync(NewSessionClient(), "admin", AdminPassword);

    public async Task<SessionClient> LoginAsync(SessionClient client, string username, string password)
    {
        var res = await client.PostJsonAsync("/api/auth/login", new { username, password });
        var body = await res.ReadEnvelopeAsync();
        Assert.True(body.Success, $"登录失败({username}):{body.Message}");
        // 令牌 purpose 绑定用户名:登录后必须带 Cookie 重签,否则后续写请求恒 400 swapped(前端 ensureCsrfToken 同款)
        await client.SendAsync(new HttpRequestMessage(HttpMethod.Get, "/api/auth/csrf"));
        return client;
    }

    /// <summary>
    /// ALTCHA 合法 payload(2026-10-04 替代验证码码值直读):拉挑战 → AltchaPow.SolveChallenge
    /// 本地解 PoW → 组 base64(JSON{challenge, solution})(widget 同款组装)。每个 payload
    /// 求解平均 256 次 PBKDF2-5000(约 1s),兼作协议连通性测试——能解出即证明签发形状与库兼容。
    /// </summary>
    public async Task<string> NewAltchaPayloadAsync(
        SessionClient client, string path = "/api/portal/auth/captcha")
    {
        var json = await client.Http.GetStringAsync(path);
        var challenge = JsonSerializer.Deserialize<Challenge>(json, AltchaJson.SerializerOptions);
        Assert.NotNull(challenge);
        var solution = AltchaPow.SolveChallenge(new SolveChallengeOptions { Challenge = challenge });
        return Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(
            new Payload { Challenge = challenge, Solution = solution }, AltchaJson.SerializerOptions));
    }

    private static async Task<SessionClient> AdminClientOnAsync(
        WebApplicationFactory<Program> factory, SessionClient? existing = null)
    {
        var client = existing ?? new SessionClient(factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false }));
        var res = await client.PostJsonAsync("/api/auth/login", new { username = "admin", password = AdminPassword });
        var body = await res.ReadEnvelopeAsync();
        Assert.True(body.Success, $"登录失败(admin):{body.Message}");
        await client.SendAsync(new HttpRequestMessage(HttpMethod.Get, "/api/auth/csrf"));
        return client;
    }

    /// <summary>审核通过存量门户账号(可选同时授予专家)。</summary>
    public async Task ApprovePortalUserAsync(string loginName, bool grantExpert = false)
    {
        var admin = await AdminClientAsync();
        var userId = await admin.FindPortalUserIdAsync(loginName);
        var review = await admin.PostEnvelopeAsync(
            $"/api/portal-admin/users/{userId}/review", new { approve = true, grantExpert });
        Assert.True(review.Success, review.Message);
    }

    /// <summary>Isolated portal host and approved user shared by the portal write integration tests.</summary>
    private static WebApplicationFactory<Program>? portalHostFactory;
    private static SessionClient? portalWriteClient;
    private static readonly SemaphoreSlim portalWriteClientGate = new(1, 1);

    private static WebApplicationFactory<Program> PortalHostFactory(ServerFixture fixture) =>
        portalHostFactory ??= new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("ConnectionStrings:Default", fixture.ConnectionString);
            b.UseSetting("XsBigData:BootstrapAdminPassword", AdminPassword);
            b.UseSetting("Alerting:Notify:DispatchIntervalSeconds", "3600");
            b.UseSetting("RateLimiting:PortalAuthPermitLimit", "500");
            b.UseSetting("RateLimiting:PortalWritePermitLimit", "500");
            // Argon2 降参同主 Host(门户 Host 也要跑登录/注册的口令派生)
            b.UseSetting("XsBigData:Argon2:MemoryKiB", "8192");
            b.UseSetting("XsBigData:Argon2:TimeCost", "1");
        });

    public async Task<SessionClient> NewIsolatedPortalWriteClientAsync(string loginName, bool grantExpert = true)
    {
        if (portalWriteClient is { } cached)
        {
            return cached;
        }

        await portalWriteClientGate.WaitAsync();
        try
        {
            if (portalWriteClient is { } cached2)
            {
                return cached2;
            }

            var factory = PortalHostFactory(this);
            var anon = new SessionClient(factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false }));
            var registerPayload = await NewAltchaPayloadAsync(anon);
            var registered = await anon.PostEnvelopeAsync("/api/portal/auth/register", new
            {
                loginName,
                password = AdminPassword,
                altcha = registerPayload,
                mobilePhone = "13801380000",
                level = "Personal",
                customerName = "测试户",
            });
            Assert.True(registered.Success, registered.Message);

            // 审核走共享 Host 的进程级 admin 会话(ScreenSeedHelpers),不占门户 Host 的管理端登录预算;
            // grantExpert 授予专家身份(留言专家端需要;上传/供需/申报不校验等级)
            var shared = await this.AdminAsync();
            var userId = await shared.FindPortalUserIdAsync(loginName);
            var review = await shared.PostEnvelopeAsync(
                $"/api/portal-admin/users/{userId}/review", new { approve = true, grantExpert });
            Assert.True(review.Success, review.Message);

            var client = new SessionClient(factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false }));

            var loginPayload = await NewAltchaPayloadAsync(client);
            var login = await client.PostJsonAsync("/api/portal/auth/login", new
            {
                loginName,
                password = AdminPassword,
                altcha = loginPayload,
            });
            var loginBody = await login.ReadEnvelopeAsync();
            Assert.True(loginBody.Success, loginBody.Message);

            using var csrf = await client.GetAsync("/api/portal/auth/state");
            csrf.EnsureSuccessStatusCode();
            portalWriteClient = client;
            return client;
        }
        finally
        {
            portalWriteClientGate.Release();
        }
    }

    /// <summary>注册→审核通过(可选授予专家)→登录,返回已登录的门户会话客户端。</summary>
    public async Task<SessionClient> RegisterApprovedPortalUserAsync(string loginName, bool grantExpert = false)
    {
        var anon = NewSessionClient();
        var registerPayload = await NewAltchaPayloadAsync(anon);
        var registered = await anon.PostEnvelopeAsync("/api/portal/auth/register", new
        {
            loginName,
            password = AdminPassword,
            altcha = registerPayload,
            mobilePhone = "13801380000",
            level = "Personal",
            customerName = "测试户",
        });
        Assert.True(registered.Success, registered.Message);

        var admin = await AdminClientAsync();
        var userId = await admin.FindPortalUserIdAsync(loginName);
        var review = await admin.PostEnvelopeAsync(
            $"/api/portal-admin/users/{userId}/review", new { approve = true, grantExpert });
        Assert.True(review.Success, review.Message);

        var client = NewSessionClient();
        var loginPayload = await NewAltchaPayloadAsync(client);
        var login = await client.PostJsonAsync("/api/portal/auth/login", new
        {
            loginName,
            password = AdminPassword,
            altcha = loginPayload,
        });
        var loginBody = await login.ReadEnvelopeAsync();
        Assert.True(loginBody.Success, loginBody.Message);
        using var csrf = await client.GetAsync("/api/portal/auth/state");
        csrf.EnsureSuccessStatusCode();
        return client;
    }
}

[CollectionDefinition(ServerFixture.CollectionName)]
public sealed class ServerTestCollection : ICollectionFixture<ServerFixture>;

/// <summary>
/// 手工 Cookie 罐客户端:捕获 Set-Cookie、请求回填 Cookie 头、写请求自动带 CSRF 双提交头
/// (读 XSRF-REQUEST 罐值回填 X-XSRF-TOKEN;后端校验用的 cookie 形态 XSRF-TOKEN 随罐发送)。
/// </summary>
public sealed class SessionClient
{
    private readonly Dictionary<string, string> cookies = new(StringComparer.OrdinalIgnoreCase);

    public SessionClient(HttpClient http) => Http = http;

    public HttpClient Http { get; }

    /// <summary>罐键清单(诊断用)。</summary>
    public string DumpCookieKeys() => string.Join(',', cookies.Keys);

    public string DumpCookieHeader() =>
        string.Join("; ", cookies.Select(kv => $"{kv.Key}={kv.Value[..Math.Min(20, kv.Value.Length)]}…"));

    public string? RawCookie(string name) => cookies.GetValueOrDefault(name);

    public async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req)
    {
        // 写请求前保证已有防伪令牌对:登录豁免路径不发签发,首个写请求会被中间件 400 拦下——
        // 与前端 ensureCsrfToken 同款引导,这里收敛进客户端
        var isUnsafe = req.Method == HttpMethod.Post || req.Method == HttpMethod.Put
            || req.Method == HttpMethod.Delete || req.Method == HttpMethod.Patch;
        if (isUnsafe && !cookies.ContainsKey("XSRF-REQUEST"))
        {
            using var bootstrap = new HttpRequestMessage(HttpMethod.Get, CsrfBootstrapPath(req));
            using var issued = await SendRawAsync(bootstrap);
        }

        if (isUnsafe && !req.Headers.Contains("X-XSRF-TOKEN"))
            AttachCsrf(req);
        return await SendRawAsync(req);
    }

    private static string CsrfBootstrapPath(HttpRequestMessage request)
    {
        var path = request.RequestUri is { IsAbsoluteUri: true } uri
            ? uri.AbsolutePath
            : request.RequestUri?.OriginalString;
        return path?.StartsWith("/api/portal/", StringComparison.Ordinal) == true
            ? "/api/portal/auth/state"
            : "/api/auth/csrf";
    }

    private async Task<HttpResponseMessage> SendRawAsync(HttpRequestMessage req)
    {
        if (cookies.Count > 0)
        {
            req.Headers.TryAddWithoutValidation("Cookie",
                string.Join("; ", cookies.Select(kv => $"{kv.Key}={kv.Value}")));
        }

        var res = await Http.SendAsync(req);

        if (res.StatusCode == System.Net.HttpStatusCode.BadRequest
            && (await res.Content.ReadAsStringAsync()).Contains("\u9632\u4f2a\u4ee4\u724c", StringComparison.Ordinal))
        {
            res.Dispose();
            using var bootstrap = new HttpRequestMessage(HttpMethod.Get, CsrfBootstrapPath(req));
            using var issued = await SendRawAsync(bootstrap);
            // Leave the original content owned by the original request.
            using var retry = new HttpRequestMessage(req.Method, req.RequestUri) { Content = req.Content };
            try
            {
                foreach (var header in req.Headers)
                {
                    if (header.Key is not ("Cookie" or "X-XSRF-TOKEN"))
                        retry.Headers.TryAddWithoutValidation(header.Key, header.Value);
                }
                AttachCsrf(retry);
                if (cookies.Count > 0)
                    retry.Headers.TryAddWithoutValidation("Cookie",
                        string.Join("; ", cookies.Select(kv => $"{kv.Key}={kv.Value}")));
                res = await Http.SendAsync(retry);
            }
            finally
            {
                retry.Content = null;
            }
        }

        CaptureCookies(res);
        return res;
    }

    private void CaptureCookies(HttpResponseMessage res)
    {
        if (res.Headers.TryGetValues("Set-Cookie", out var setCookies))
        {
            foreach (var raw in setCookies)
            {
                // name=value; Path=…; Expires=Thu, 01 Jan 1970 …——过期删除也照存,服务端按失效判定
                var first = raw.Split(';', 2)[0];
                var eq = first.IndexOf('=');
                if (eq > 0)
                {
                    var name = first[..eq].Trim();
                    var value = first[(eq + 1)..].Trim();
                    if (value.Length == 0)
                        cookies.Remove(name);
                    else
                        cookies[name] = value;
                }
            }
        }
    }

    public Task<HttpResponseMessage> GetAsync(string url) => SendAsync(new HttpRequestMessage(HttpMethod.Get, url));

    public Task<HttpResponseMessage> PostJsonAsync(string url, object body)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body) };
        AttachCsrf(req);
        return SendAsync(req);
    }

    public Task<HttpResponseMessage> PutJsonAsync(string url, object body)
    {
        var req = new HttpRequestMessage(HttpMethod.Put, url) { Content = JsonContent.Create(body) };
        AttachCsrf(req);
        return SendAsync(req);
    }

    public Task<HttpResponseMessage> DeleteAsync(string url)
    {
        var req = new HttpRequestMessage(HttpMethod.Delete, url);
        AttachCsrf(req);
        return SendAsync(req);
    }

    public Task<HttpResponseMessage> PostMultipartAsync(string url, MultipartFormDataContent content)
    {        var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = content };
        AttachCsrf(req);
        return SendAsync(req);
    }

    private void AttachCsrf(HttpRequestMessage req)
    {
        if (cookies.TryGetValue("XSRF-REQUEST", out var token))
        {
            req.Headers.Add("X-XSRF-TOKEN", token);
        }
    }
}

public static class IntegrationTestExtensions
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public sealed record Envelope(bool Success, string? Message, JsonElement Data, string? Code = null);

    public static async Task<Envelope> ReadEnvelopeAsync(this HttpResponseMessage res)
    {
        var raw = await res.Content.ReadAsStringAsync();
        JsonDocument doc;
        try
        {
            doc = JsonDocument.Parse(raw);
        }
        catch (JsonException)
        {
            throw new InvalidOperationException(
                $"非 JSON 响应(HTTP {(int)res.StatusCode}):{raw[..Math.Min(300, raw.Length)]}");
        }
        var root = doc.RootElement;
        if (!root.TryGetProperty("success", out _))
        {
            var hasHeader = res.RequestMessage?.Headers.Contains("X-XSRF-TOKEN") == true;
            var cookieHeader = string.Empty;
            if (res.RequestMessage is not null
                && res.RequestMessage.Headers.TryGetValues("Cookie", out var ck))
            {
                cookieHeader = string.Join(';', ck);
            }

            throw new InvalidOperationException(
                $"非信封 JSON 响应(HTTP {(int)res.StatusCode}) {res.RequestMessage?.Method} {res.RequestMessage?.RequestUri}"
                + $" xsrfHeader={hasHeader} cookie={cookieHeader.AsSpan(0, Math.Min(500, cookieHeader.Length)).ToString()}"
                + $":{raw[..Math.Min(200, raw.Length)]}");
        }

        return new Envelope(
            root.GetProperty("success").GetBoolean(),
            root.TryGetProperty("message", out var m) && m.ValueKind == JsonValueKind.String ? m.GetString() : null,
            root.TryGetProperty("data", out var d) && d.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined) ? d.Clone() : default,
            root.TryGetProperty("code", out var c) && c.ValueKind == JsonValueKind.String ? c.GetString() : null);
    }

    /// <summary>POST JSON 的便捷形态:返回信封(断言 success 用例自行决定)。</summary>
    public static async Task<Envelope> PostEnvelopeAsync(this SessionClient client, string url, object body)
    {
        var res = await client.PostJsonAsync(url, body);
        return await res.ReadEnvelopeAsync();
    }

    /// <summary>PUT 的便捷形态。</summary>
    public static async Task<Envelope> PutEnvelopeAsync(this SessionClient client, string url, object body)
    {
        var res = await client.PutJsonAsync(url, body);
        return await res.ReadEnvelopeAsync();
    }

    /// <summary>GET 的便捷形态。</summary>
    public static async Task<Envelope> GetEnvelopeAsync(this SessionClient client, string url)
    {
        var res = await client.GetAsync(url);
        return await res.ReadEnvelopeAsync();
    }

    /// <summary>经管理端列表接口按登录名取门户账号 id(审核流的定位手段)。</summary>
    public static async Task<int> FindPortalUserIdAsync(this SessionClient admin, string loginName)
    {
        var body = await admin.GetEnvelopeAsync($"/api/portal-admin/users?keyword={Uri.EscapeDataString(loginName)}");
        Assert.True(body.Success);
        foreach (var item in body.Data.GetProperty("items").EnumerateArray())
        {
            if (item.GetProperty("loginName").GetString() == loginName)
            {
                return item.GetProperty("id").GetInt32();
            }
        }

        Assert.Fail($"门户账号不存在:{loginName}");
        return 0;
    }

    /// <summary>经 /api/menus 菜单树按权限码取叶节点 id(角色授权用)。</summary>
    public static async Task<int[]> FindMenuIdsByPermsAsync(this SessionClient admin, params string[] perms)
    {
        var body = await admin.GetEnvelopeAsync("/api/menus");
        Assert.True(body.Success);
        var found = new List<int>();
        Collect(body.Data, perms, found);
        Assert.True(perms.All(p => found.Count > 0), $"菜单树中未找到权限码:{string.Join(',', perms)}");
        return [.. found];

        static void Collect(JsonElement node, string[] perms, List<int> into)
        {
            // 根可能是数组(菜单树顶层)或单个节点
            if (node.ValueKind == System.Text.Json.JsonValueKind.Array)
            {
                foreach (var item in node.EnumerateArray())
                {
                    Collect(item, perms, into);
                }

                return;
            }

            if (node.TryGetProperty("perms", out var p) && p.ValueKind == JsonValueKind.String)
            {
                var code = p.GetString();
                if (code is not null && perms.Contains(code))
                {
                    into.Add(node.GetProperty("id").GetInt32());
                }
            }

            if (node.TryGetProperty("children", out var children) && children.ValueKind == JsonValueKind.Array)
            {
                foreach (var child in children.EnumerateArray())
                {
                    Collect(child, perms, into);
                }
            }
        }
    }
}
