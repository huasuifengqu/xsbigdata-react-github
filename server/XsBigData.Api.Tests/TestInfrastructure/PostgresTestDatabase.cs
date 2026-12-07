using Testcontainers.PostgreSql;

namespace XsBigData.Api.Tests;

/// <summary>
/// 测试用 PostgreSQL 可用性保障(审查 M-3 收口):原先"无库环境静默跳过"让启动冒烟、
/// 端点授权全量扫描、幂等管线这几道回归防线恰好在最需要它们的 CI 上静默变绿。
/// 测试类共享同一次解析和结果，解析顺序如下：
///   ① 环境变量 XSBIGDATA_TEST_PG(显式连接串,注入 ConnectionStrings__Default);
///   ② 测试产物 appsettings.json 的连接串端点 TCP 可达(开发机现状,零行为变化);
///   ③ Testcontainers 尝试启动 PostgreSQL 18 容器，镜像版本与 ServerFixture 一致。
///   ④ 容器启动失败时，XSBIGDATA_REQUIRE_TEST_DB=1 会让测试失败，其他环境记录警告后允许跳过。
/// 容器生命周期交由 Testcontainers 资源回收器(Ryuk)随进程退出清理,无需显式 Dispose。
/// </summary>
public static class PostgresTestDatabase
{
    /// <summary>显式连接串覆盖的环境变量名(CI 无 Docker、但有外部测试库时用)。</summary>
    public const string OverrideEnvName = "XSBIGDATA_TEST_PG";

    internal const string DefaultImage = "postgres:18-alpine";

    // 并行测试必须共享正在解析的任务，避免各自启动容器并覆盖进程连接串。
    private static readonly Lazy<Task<bool>> Resolution = new(ResolveAsync);

    public static Task<bool> EnsureAvailableAsync() => Resolution.Value;

    private static async Task<bool> ResolveAsync()
    {
        // ① 显式覆盖:CI 直接指一个可用实例,跳过探测
        var explicitCs = Environment.GetEnvironmentVariable(OverrideEnvName);
        if (!string.IsNullOrWhiteSpace(explicitCs))
        {
            Environment.SetEnvironmentVariable("ConnectionStrings__Default", explicitCs);
            return true;
        }

        // ② 现状路径:appsettings 端点可达(开发机有库,行为与原先一致)
        if (await AppsettingsEndpointReachableAsync())
        {
            return true;
        }

        // ③ Testcontainers:无 Docker 时容器启动抛异常,按不可用处理并显式留痕
        try
        {
            // Testcontainers 4.15.0 起无参构造已过时(CS0618),镜像改经构造参数传入(语义等价)
            var c = new PostgreSqlBuilder(DefaultImage)
                .Build();
            await c.StartAsync();
            Environment.SetEnvironmentVariable("ConnectionStrings__Default", c.GetConnectionString());
            return true;
        }
        catch (Exception e)
        {
            if (Environment.GetEnvironmentVariable("XSBIGDATA_REQUIRE_TEST_DB") == "1")
                throw new InvalidOperationException("集成门禁要求可用的 PostgreSQL，测试库启动失败", e);

            Console.WriteLine(
                $"[XsBigData 测试][Warning] PostgreSQL 不可达且无法拉起一次性容器({e.GetType().Name}: {e.Message}),"
                + "依赖数据库的测试(启动冒烟/授权扫描/幂等管线)将跳过——这些防线在本轮不生效。"
                + $"CI 建议安装 Docker,或设置 {OverrideEnvName} 指向可用实例。");
            return false;
        }
    }

    /// <summary>
    /// 测试生效的连接串:解析顺序里已注入 ConnectionStrings__Default 的(①/③)返回注入值,
    /// 否则回落测试产物 appsettings.json(②现状)。需要拿连接串做旁路探测的测试(如
    /// legacy_mirror 结构检查)一律经此处取值,保证与 Host 实际连接的是同一个库。
    /// </summary>
    public static string? EffectiveConnectionString()
    {
        var injected = Environment.GetEnvironmentVariable("ConnectionStrings__Default");
        if (!string.IsNullOrWhiteSpace(injected))
        {
            return injected;
        }

        var configPath = Path.Combine(AppContext.BaseDirectory, "appsettings.json");
        if (!File.Exists(configPath))
        {
            return null;
        }

        var json = System.Text.Json.JsonDocument.Parse(
            File.ReadAllText(configPath),
            new System.Text.Json.JsonDocumentOptions { CommentHandling = System.Text.Json.JsonCommentHandling.Skip }).RootElement;
        return json.TryGetProperty("ConnectionStrings", out var section)
            && section.TryGetProperty("Default", out var value)
            ? value.GetString()
            : null;
    }

    /// <summary>按测试产物目录 appsettings.json 的连接串探测数据库端口(2 秒超时)。</summary>
    private static async Task<bool> AppsettingsEndpointReachableAsync()
    {
        var (host, port) = ReadDatabaseEndpoint();
        try
        {
            using var tcp = new System.Net.Sockets.TcpClient();
            var connect = tcp.ConnectAsync(host, port);
            var completed = await Task.WhenAny(connect, Task.Delay(TimeSpan.FromSeconds(2)));
            return completed == connect && tcp.Connected;
        }
        catch (System.Net.Sockets.SocketException)
        {
            return false;
        }
    }

    private static (string Host, int Port) ReadDatabaseEndpoint()
    {
        // WebApplicationFactory 的 ContentRoot 指向测试产物目录,其 appsettings.json 与 API 侧同源
        var configPath = Path.Combine(AppContext.BaseDirectory, "appsettings.json");
        string? connectionString = null;
        if (File.Exists(configPath))
        {
            // appsettings.json 允许 JSON 注释,解析时跳过
            var json = System.Text.Json.JsonDocument.Parse(
                File.ReadAllText(configPath),
                new System.Text.Json.JsonDocumentOptions { CommentHandling = System.Text.Json.JsonCommentHandling.Skip }).RootElement;
            if (json.TryGetProperty("ConnectionStrings", out var section)
                && section.TryGetProperty("Default", out var value))
            {
                connectionString = value.GetString();
            }
        }

        // 极简解析 Host=/Port=;缺省回落 localhost:5432(与仓库 appsettings 默认一致)
        string host = "localhost";
        var port = 5432;
        foreach (var part in connectionString?.Split(';', StringSplitOptions.RemoveEmptyEntries) ?? [])
        {
            var kv = part.Split('=', 2);
            if (kv.Length != 2)
            {
                continue;
            }

            if (kv[0].Trim().Equals("Host", StringComparison.OrdinalIgnoreCase))
            {
                host = kv[1].Trim();
            }
            else if (kv[0].Trim().Equals("Port", StringComparison.OrdinalIgnoreCase)
                && int.TryParse(kv[1].Trim(), out var parsed))
            {
                port = parsed;
            }
        }

        return (host, port);
    }
}
