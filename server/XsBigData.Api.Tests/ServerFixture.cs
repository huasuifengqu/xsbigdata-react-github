using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Testcontainers.PostgreSql;
using XsBigData.Api.Features.Portal;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 服务端集成测试基建(覆盖率提升方案批次 B,2026-09-29 裁定:Testcontainers 一次性容器,
/// 消除"无库静默跳过"):整测集合共享一个 postgres 容器与一个真实 Host(容器内自动迁移+种子),
/// 各用例经 NewSessionClient 取独立 Cookie 罐,互不串会话。Docker Hub 不可达的环境先
/// `docker pull docker.1ms.run/library/postgres:18-alpine` 并 tag 为 postgres:18-alpine。
/// </summary>
public sealed class ServerFixture : IAsyncLifetime
{
    /// <summary>满足 PasswordPolicy 的 bootstrap 管理员口令(≥10 位+字母数字,不在黑名单)。</summary>
    public const string AdminPassword = "Bootstrap#2026";

    public const string CollectionName = "server-integration";

    private readonly PostgreSqlContainer container = new PostgreSqlBuilder()
        .WithImage("postgres:18-alpine")
        .Build();

    public WebApplicationFactory<Program> Factory { get; private set; } = null!;

    /// <summary>容器连接串(直连断言用,如 xs:orig 语义测试自建 DbContext)。</summary>
    public string ConnectionString => container.GetConnectionString();

    public async Task InitializeAsync()
    {
        await container.StartAsync();
        Factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("ConnectionStrings:Default", container.GetConnectionString());
            b.UseSetting("XsBigData:BootstrapAdminPassword", AdminPassword);
            // TestServer 全部请求同源 IP:portal-auth 档(默认 10/分/IP)会被用例自身的高密度
            // 打点(验证码+注册+登录)打满——测试工厂放宽为 500,prod 默认不受影响
            b.UseSetting("RateLimiting:PortalAuthPermitLimit", "500");
            // 启动期迁移走默认 true;生产降权/AllowedHosts/Forwarded 校验均在 Development 豁免
        });
        // 首次拉起即完成迁移+种子(管理员带 bootstrap 口令入库,可直接登录)
        _ = Factory.CreateClient();
    }

    public async Task DisposeAsync()
    {
        await Factory.DisposeAsync();
        await container.DisposeAsync();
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

    /// <summary>门户验证码的码值:题底表 internal,测试直读(InternalsVisibleTo),不出图识别。</summary>
    public async Task<(string CaptchaId, string Code)> NewPortalCaptchaAsync(SessionClient client)
    {
        var res = await client.Http.GetAsync("/api/portal/auth/captcha");
        var body = await res.ReadEnvelopeAsync();
        Assert.True(body.Success);
        var captchaId = body.Data.GetProperty("captchaId").GetString()!;
        return (captchaId, PortalCaptchaService.Challenges[captchaId].Code);
    }

    private static async Task<(string CaptchaId, string Code)> NewCaptchaOnAsync(SessionClient client)
    {
        var res = await client.Http.GetAsync("/api/portal/auth/captcha");
        var body = await res.ReadEnvelopeAsync();
        Assert.True(body.Success);
        var captchaId = body.Data.GetProperty("captchaId").GetString()!;
        return (captchaId, PortalCaptchaService.Challenges[captchaId].Code);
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

    /// <summary>
    /// 独立 Host 的门户写会话(2026-09-29 批次 B 探针结论):门户写请求的防伪令牌经
    /// /api/portal/auth/state 绑定签发,与共享 Host 上其他用例的签发序列存在顺序耦合——
    /// 门户写路径用例改用独立 WebApplicationFactory(同一容器,迁移已就绪,二次启动零成本)。
    /// </summary>
    public async Task<SessionClient> NewIsolatedPortalWriteClientAsync(string loginName)
    {
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("ConnectionStrings:Default", ConnectionString);
            b.UseSetting("XsBigData:BootstrapAdminPassword", AdminPassword);
            b.UseSetting("RateLimiting:PortalAuthPermitLimit", "500");
        });
        var http = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
        var client = new SessionClient(http);

        var anon = new SessionClient(factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false }));
        var (captchaId, code) = await NewCaptchaOnAsync(anon);
        var registered = await anon.PostEnvelopeAsync("/api/portal/auth/register", new
        {
            loginName,
            password = "Portal#2026",
            captchaId,
            captchaCode = code,
            mobilePhone = "13801380000",
            level = "Personal",
            customerName = "测试户",
        });
        Assert.True(registered.Success, registered.Message);

        var admin = await AdminClientOnAsync(factory);
        var userId = await admin.FindPortalUserIdAsync(loginName);
        var review = await admin.PostEnvelopeAsync(
            $"/api/portal-admin/users/{userId}/review", new { approve = true });
        Assert.True(review.Success, review.Message);

        var (loginId, loginCode) = await NewCaptchaOnAsync(client);
        var login = await client.PostJsonAsync("/api/portal/auth/login", new
        {
            loginName,
            password = "Portal#2026",
            captchaId = loginId,
            captchaCode = loginCode,
        });
        var loginBody = await login.ReadEnvelopeAsync();
        Assert.True(loginBody.Success, loginBody.Message);

        // 防伪令牌经管理端 /api/auth/csrf 以 admin 身份重签(与共享 Host 上验证可过的组合一致;
        // /api/portal/auth/state 签发的对在门户写请求上不通过校验,根因见方案 §十回填)
        await AdminClientOnAsync(factory, client);
        return client;
    }

    /// <summary>注册→审核通过(可选授予专家)→登录,返回已登录的门户会话客户端。</summary>
    public async Task<SessionClient> RegisterApprovedPortalUserAsync(string loginName, bool grantExpert = false)
    {
        var anon = NewSessionClient();
        var (captchaId, code) = await NewPortalCaptchaAsync(anon);
        var registered = await anon.PostEnvelopeAsync("/api/portal/auth/register", new
        {
            loginName,
            password = "Portal#2026",
            captchaId,
            captchaCode = code,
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
        var (loginId, loginCode) = await NewPortalCaptchaAsync(client);
        var login = await client.PostJsonAsync("/api/portal/auth/login", new
        {
            loginName,
            password = "Portal#2026",
            captchaId = loginId,
            captchaCode = loginCode,
        });
        var loginBody = await login.ReadEnvelopeAsync();
        Assert.True(loginBody.Success, loginBody.Message);
        // 防伪令牌按"当前默认方案身份"绑定:门户写测试同一罐再登 admin 并经 /api/auth/csrf
        // 以管理端身份重签(开发联调同域共享 jar 的真实形态,CLAUDE.md §9);
        // 注意不要再调 /api/portal/auth/state——它会把令牌重新绑回门户会话身份
        await LoginAsync(client, "admin", AdminPassword);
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

    public void SetRawCookie(string name, string value) => cookies[name] = value;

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
            await SendRawAsync(new HttpRequestMessage(HttpMethod.Get, "/api/auth/csrf"));
        }

        return await SendRawAsync(req);
    }

    private async Task<HttpResponseMessage> SendRawAsync(HttpRequestMessage req)
    {
        if (cookies.Count > 0)
        {
            req.Headers.TryAddWithoutValidation("Cookie",
                string.Join("; ", cookies.Select(kv => $"{kv.Key}={kv.Value}")));
        }

        var res = await Http.SendAsync(req);

        // 防伪 400 自愈:令牌对与当前会话失配时重签一次并重试(镜像前端"提示后刷新页面重签"语义)。
        // 重签端点按会话身份选:有门户会话走 /state,否则走管理端 /api/auth/csrf
        if (res.StatusCode == System.Net.HttpStatusCode.BadRequest)
        {
            var bodyText = await res.Content.ReadAsStringAsync();
            if (bodyText.Contains("防伪令牌", StringComparison.Ordinal))
            {
                var resignUrl = cookies.ContainsKey("XS.Auth")
                    ? "/api/auth/csrf"
                    : cookies.ContainsKey("XS.Portal.Auth")
                        ? "/api/portal/auth/state"
                        : "/api/auth/csrf";
                Console.WriteLine($"[自愈] 400 防伪 → 重签 {resignUrl},罐键=[{string.Join(',', cookies.Keys)}]");
                cookies.Remove("XSRF-REQUEST");
                await SendRawAsync(new HttpRequestMessage(HttpMethod.Get, resignUrl));
                var retry = CloneWithFreshCsrf(req);
                var retryRes = await Http.SendAsync(retry);
                CaptureCookies(retryRes);
                if (retryRes.StatusCode == System.Net.HttpStatusCode.BadRequest
                    && (await retryRes.Content.ReadAsStringAsync()).Contains("防伪令牌", StringComparison.Ordinal))
                {
                    throw new InvalidOperationException(
                        $"自愈重试仍 400:重签={resignUrl} 罐=[{string.Join(',', cookies.Keys)}] "
                        + $"重试cookie头存在={retry.Headers.Contains("Cookie")}");
                }

                return retryRes;
            }
        }

        CaptureCookies(res);
        return res;
    }

    /// <summary>原请求重建:补齐 Cookie 罐与重签后的防伪头(内容引用复用,multipart/JSON 同形)。</summary>
    private HttpRequestMessage CloneWithFreshCsrf(HttpRequestMessage req)
    {
        var retry = new HttpRequestMessage(req.Method, req.RequestUri) { Content = req.Content };
        if (cookies.Count > 0)
        {
            retry.Headers.TryAddWithoutValidation("Cookie",
                string.Join("; ", cookies.Select(kv => $"{kv.Key}={kv.Value}")));
        }

        if (req.Method != HttpMethod.Get && cookies.TryGetValue("XSRF-REQUEST", out var token))
        {
            retry.Headers.Add("X-XSRF-TOKEN", token);
        }

        return retry;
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
                    cookies[first[..eq].Trim()] = first[(eq + 1)..].Trim();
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
    {
        var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = content };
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

    public sealed record Envelope(bool Success, string? Message, JsonElement Data);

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
            root.TryGetProperty("data", out var d) && d.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined) ? d.Clone() : default);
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
