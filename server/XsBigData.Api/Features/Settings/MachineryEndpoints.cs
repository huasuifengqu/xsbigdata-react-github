using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.System;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Settings;

/// <summary>system_settings 键:无人农机平台(联适 UM)地址与登录凭据。</summary>
public static class MachineryKeys
{
    public const string BaseUrl = "external.machinery";
    public const string Username = "external.machinery.username";
    public const string Password = "external.machinery.password";
}

/// <summary>
/// 无人农机平台(联适 UM)配置与令牌:大屏"无人农机"tab 的数据源,老版 9927
/// index_nobodyMachinery.html 的收敛复刻——老版把账号密码硬编码在前端 JS 由浏览器直登第三方,
/// 新链路把登录收敛到后端(凭据存 system_settings,密码 DataProtection 加密、接口永不回显),
/// 前端只拿拼好令牌的监控页嵌入地址,平台地址不出现在前端。
/// </summary>
public static class MachineryEndpoints
{
    /// <summary>密码加密目的串(与硬盘录像机同形制,目的串隔离)。</summary>
    private const string ProtectorPurpose = "XsBigData:MachineryCredential";

    /// <summary>令牌提前作废余量:联适令牌 24 小时有效,到期前 10 分钟即视为过期重登,避免嵌入页中途掉线。</summary>
    internal static readonly TimeSpan ExpiryMargin = TimeSpan.FromMinutes(10);

    public static IEndpointRouteBuilder MapMachineryEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/machinery").WithTags("无人农机");

        // 配置属系统设置域,授权口径与 /api/settings/external 对齐(systemSetting:manage);
        // 审查 XS-SEC-06:view-url 返回联适平台 24h 业务令牌 URL,与天气/电力大屏代理对齐,
        // 改挂 screen:view 权限(原仅要求登录,任何低权账号可取平台令牌)
        group.MapGet("/config", GetConfigAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope<MachineryConfig>();
        group.MapPut("/config", PutConfigAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope();
        group.MapGet("/view-url", GetViewUrlAsync).RequirePermission(AppPermissions.ScreenView)
            .ProducesEnvelope<MachineryViewUrl>();

        return app;
    }

    /// <summary>配置读取(密码不回显,只回"已配置"标记,口径同硬盘录像机)。</summary>
    public sealed record MachineryConfig(string? BaseUrl, string? Username, bool HasPassword);

    /// <summary>配置保存(password 留空 = 不修改密码,口径同硬盘录像机)。</summary>
    public sealed record SaveMachineryConfig(string? BaseUrl, string? Username, string? Password);

    /// <summary>大屏嵌入地址:拼好令牌的实时监控页 URL 与会话到期时间(Unix 毫秒)。</summary>
    public sealed record MachineryViewUrl(string Url, long ExpiresAt);

    private static async Task<IResult> GetConfigAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var rows = await SettingEndpoints.ReadSettingsAsync(db,
            [MachineryKeys.BaseUrl, MachineryKeys.Username, MachineryKeys.Password], ct);
        return Results.Ok(ApiResponse<MachineryConfig>.Ok(new MachineryConfig(
            rows.GetValueOrDefault(MachineryKeys.BaseUrl),
            rows.GetValueOrDefault(MachineryKeys.Username),
            !string.IsNullOrEmpty(rows.GetValueOrDefault(MachineryKeys.Password)))));
    }

    private static async Task<IResult> PutConfigAsync(
        SaveMachineryConfig req, XsBigDataDbContext db, HttpContext http,
        IDataProtectionProvider protector, AuditService audit, CancellationToken ct)
    {
        var baseUrl = SettingEndpoints.Normalize(req.BaseUrl);
        if (baseUrl is not null && SettingEndpoints.ValidateExternalUrl(baseUrl) is { } error)
        {
            return Results.Ok(ApiResult.Fail(error));
        }

        var username = SettingEndpoints.Normalize(req.Username);

        // 地址/账号沿用通用 upsert 语义(清空 = 删除 = 未配置);密码单独处理:留空 = 不修改
        await SettingEndpoints.StageSettingsAsync(db, http,
            [(MachineryKeys.BaseUrl, baseUrl), (MachineryKeys.Username, username)], ct);
        await db.SaveChangesAsync(ct);

        var passwordChanged = false;
        var password = req.Password?.Trim();
        if (!string.IsNullOrEmpty(password))
        {
            var row = await db.SystemSettings.FirstOrDefaultAsync(s => s.Key == MachineryKeys.Password, ct);
            var enc = protector.CreateProtector(ProtectorPurpose).Protect(password);
            if (row is null)
            {
                db.SystemSettings.Add(new SystemSetting
                {
                    Key = MachineryKeys.Password,
                    Value = enc,
                    UpdaterId = http.User.CurrentUserId,
                    UpdateTime = Infrastructure.BeijingClock.Now,
                });
            }
            else
            {
                row.Value = enc;
                row.UpdaterId = http.User.CurrentUserId;
                row.UpdateTime = Infrastructure.BeijingClock.Now;
            }

            passwordChanged = true;
        }

        // 两次业务 SaveChanges(地址/账号一趟,密码一趟):Enqueue 并入最后一次 SaveChanges 原子落库
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "系统设置",
            $"更新了无人农机平台配置(地址:{baseUrl ?? "未配置"};账号:{username ?? "未配置"};密码:{(passwordChanged ? "已更新" : "未变更")})");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    /// <summary>大屏嵌入地址:后端代登联适 UM 取令牌,拼实时监控页地址返回(平台地址对前端只此一处出现)。</summary>
    private static async Task<IResult> GetViewUrlAsync(
        XsBigDataDbContext db, MachineryTokenService tokens, IDataProtectionProvider protector,
        ILoggerFactory loggerFactory, CancellationToken ct)
    {
        var rows = await SettingEndpoints.ReadSettingsAsync(db,
            [MachineryKeys.BaseUrl, MachineryKeys.Username, MachineryKeys.Password], ct);
        var baseUrl = rows.GetValueOrDefault(MachineryKeys.BaseUrl);
        var username = rows.GetValueOrDefault(MachineryKeys.Username);
        var passwordEnc = rows.GetValueOrDefault(MachineryKeys.Password);
        if (string.IsNullOrWhiteSpace(baseUrl) || string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(passwordEnc))
        {
            return Results.NotFound(ApiResult.Fail("无人农机平台未配置(地址/账号/密码缺一不可),请到系统设置维护"));
        }

        string password;
        try
        {
            password = protector.CreateProtector(ProtectorPurpose).Unprotect(passwordEnc);
        }
        catch (CryptographicException)
        {
            // 密文被换库搬移/密钥轮换后无法解密:明说让管理员重存密码,不回 500(统一信封,2026-10-13)
            return Results.Json(ApiResult.Fail("无人农机平台密码解密失败,请到系统设置重新保存密码"),
                statusCode: StatusCodes.Status502BadGateway);
        }

        try
        {
            var (token, expiresAt) = await tokens.GetTokenAsync(baseUrl, username, password, ct);
            var url = QueryHelpers.AddQueryString(
                $"{baseUrl.TrimEnd('/')}/index/realtimemonitoring", "token", token);
            return Results.Ok(ApiResponse<MachineryViewUrl>.Ok(
                new MachineryViewUrl(url, expiresAt.ToUnixTimeMilliseconds())));
        }
        catch (InvalidOperationException ex)
        {
            // 裸 message 收口(2026-10-13):统一信封 + 细节落日志。令牌服务抛出的均为固定业务文案
            // (上游拒绝原因在 LoginAsync 内记日志,不再拼进消息),信封原样携带,前端按既有分支提示
            loggerFactory.CreateLogger(typeof(MachineryEndpoints))
                .LogWarning(ex, "无人农机平台嵌入地址获取失败(502)");
            return Results.Json(ApiResult.Fail(ex.Message), statusCode: StatusCodes.Status502BadGateway);
        }
    }
}

/// <summary>
/// 联适 UM 登录客户端 + 令牌缓存:SemaphoreSlim 单飞防并发穿透;缓存键为"地址|账号|密码"的
/// SHA-256 摘要(审查 L-3:明文密码不驻留单例内存)——管理员改凭据后旧缓存自动失效,无需显式清理。
/// 审查 N-3:缓存快照用不可变 record + volatile 引用发布——可空元组是 4 字段结构体,
/// 读写都非原子,锁外读可能撞上并发写得到"新 Token + 旧 ExpiresAt"的撕裂快照;
/// record 引用赋值天然原子。时间取注入的 TimeProvider(不再直读 DateTimeOffset.Now)。
/// </summary>
public sealed class MachineryTokenService(IHttpClientFactory factory, ILogger<MachineryTokenService> logger, TimeProvider clock)
{
    private readonly SemaphoreSlim _gate = new(1, 1);

    private sealed record CachedToken(string Key, string Token, DateTimeOffset ExpiresAt);

    private volatile CachedToken? _cache;

    /// <summary>登录失败负缓存 TTL:失败后窗口内后续请求直接快速失败,不再进 Gate 排队重试登录——
    /// 防上游故障时每个请求都串行等待一次注定失败的登录,把上游故障放大为本服务请求堆积。
    /// static 字段 = 进程级标记(对齐 NonglianwangTokenService 的同款实现)。</summary>
    private static readonly TimeSpan FailureCacheTtl = TimeSpan.FromSeconds(30);

    /// <summary>负缓存快速失败的对外文案(登录失败类错误经端点原样透传为 502 message,口径一致)。</summary>
    private const string FastFailMessage = "无人农机平台暂不可用,请稍后重试";

    /// <summary>负缓存标记:失败凭据键 + 到期时刻(Unix 毫秒,Interlocked 原子读写)。
    /// 键按凭据摘要隔离——管理员改凭据后新键不命中旧标记,无需显式清理;
    /// 两字段分开读写,键不匹配时到期时刻无意义,最坏情况只是多打一次注定失败的登录,无正确性影响。</summary>
    private static volatile string? failureKey;

    private static long failureUntilMs;

    private bool IsLoginFailed(string key) =>
        failureKey == key && Interlocked.Read(ref failureUntilMs) > clock.GetUtcNow().ToUnixTimeMilliseconds();

    private void MarkLoginFailed(string key)
    {
        failureKey = key;
        Interlocked.Exchange(ref failureUntilMs, clock.GetUtcNow().Add(FailureCacheTtl).ToUnixTimeMilliseconds());
    }

    private static void ClearLoginFailure()
    {
        failureKey = null;
        Interlocked.Exchange(ref failureUntilMs, 0);
    }

    /// <summary>取可用令牌:命中未过期缓存直接返回,否则代登一次(并发只放一个请求穿透)。</summary>
    public async Task<(string Token, DateTimeOffset ExpiresAt)> GetTokenAsync(
        string baseUrl, string username, string password, CancellationToken ct)
    {
        // B9:使用侧兜底——直写库换成私网地址的配置在出站前拦下(缓存命中路径同样受检)
        SettingEndpoints.AssertNotReservedHost(baseUrl);
        var key = CacheKey(baseUrl, username, password);
        if (_cache is { } hit && hit.Key == key && hit.ExpiresAt > clock.GetUtcNow())
        {
            return (hit.Token, hit.ExpiresAt);
        }

        // 登录失败负缓存(审查 2026-09-28):窗口内直接快速失败(对外口径与上游不可用一致),
        // 不再进 Gate 排队重试——防上游故障被逐请求重放放大
        if (IsLoginFailed(key))
        {
            throw new InvalidOperationException(FastFailMessage);
        }

        await _gate.WaitAsync(ct);
        try
        {
            // 拿锁后复查:等锁期间可能已有并发请求完成登录
            if (_cache is { } fresh && fresh.Key == key && fresh.ExpiresAt > clock.GetUtcNow())
            {
                return (fresh.Token, fresh.ExpiresAt);
            }

            try
            {
                var (token, expiresAt) = await LoginAsync(baseUrl, username, password, ct);
                ClearLoginFailure();
                _cache = new CachedToken(key, token, expiresAt);
                return (token, expiresAt);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw; // 调用方取消不属登录失败,不写负缓存(上游超时已被 LoginAsync 归一为失败异常)
            }
            catch (Exception ex)
            {
                MarkLoginFailed(key);
                logger.LogWarning("无人农机平台登录失败,负缓存 {Seconds} 秒内对该凭据快速失败:{Reason}",
                    (int)FailureCacheTtl.TotalSeconds, ex.Message);
                throw;
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>缓存键:凭据改换即失效;密码经 SHA-256 后才进键,明文不长期驻留单例内存(审查 L-3)。</summary>
    private static string CacheKey(string baseUrl, string username, string password) =>
        Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes($"{baseUrl}|{username}|{password}")));

    /// <summary>代登:老版口径——账号密码置于查询串 POST(联适接口只认这种),成功码 0,令牌 24 小时有效。</summary>
    private async Task<(string Token, DateTimeOffset ExpiresAt)> LoginAsync(
        string baseUrl, string username, string password, CancellationToken ct)
    {
        var loginUrl = QueryHelpers.AddQueryString($"{baseUrl.TrimEnd('/')}/um/api/v1/base/login",
            new Dictionary<string, string?> { ["username"] = username, ["password"] = password });

        // 复用外部服务代理 HttpClient:已禁用自动重定向(3xx 一律当失败,防 SSRF 式跟随)
        var client = factory.CreateClient(ExternalServices.ProxyHttpClientName);
        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(TimeSpan.FromSeconds(15));
        try
        {
            using var response = await client.PostAsync(loginUrl, content: null, timeoutCts.Token);
            if ((int)response.StatusCode is >= 300 and < 400)
            {
                throw new InvalidOperationException("无人农机平台登录返回了重定向响应");
            }

            // 审查 L-8:上游响应流式读取 + 与通用代理同款大小上限,防异常上游拖垮 API 内存
            await using var bodyStream = await response.Content.ReadAsStreamAsync(timeoutCts.Token);
            var body = System.Text.Encoding.UTF8.GetString(
                await HttpBodyReader.ReadCappedBodyAsync(bodyStream, timeoutCts.Token));
            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            // 审查 L-2:第三方信封字段类型不假设,code/expiresAt 非整数(小数/字符串/超 Int64)不再抛
            // InvalidOperationException/FormatException 裸 500,统一按缺失处理回固定业务文案
            var code = root.TryGetProperty("code", out var codeEl) && codeEl.ValueKind == JsonValueKind.Number
                && codeEl.TryGetInt32(out var codeValue)
                ? codeValue
                : -1;
            if (code != 0)
            {
                var reason = root.TryGetProperty("msg", out var msgEl) && msgEl.ValueKind == JsonValueKind.String
                    ? msgEl.GetString()
                    : null;
                // 文案收口(2026-10-13):上游拒绝原因(账号被锁/密码错等)只进服务端日志,
                // 不再拼进异常消息透传给用户;用户侧统一固定文案
                logger.LogWarning("无人农机平台登录被上游拒绝(原文只留日志):{Reason}", reason ?? $"code={code}");
                throw new InvalidOperationException("无人农机平台登录失败,请检查配置");
            }

            var token = root.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Object
                && data.TryGetProperty("token", out var tokenEl) && tokenEl.ValueKind == JsonValueKind.String
                ? tokenEl.GetString()
                : null;
            if (string.IsNullOrEmpty(token))
            {
                throw new InvalidOperationException("无人农机平台登录响应缺少令牌");
            }

            var expiresMs = data.TryGetProperty("expiresAt", out var expEl) && expEl.ValueKind == JsonValueKind.Number
                && expEl.TryGetInt64(out var expiresValue)
                ? expiresValue
                : 0;
            var expiresAt = expiresMs > 0
                ? DateTimeOffset.FromUnixTimeMilliseconds(expiresMs) - MachineryEndpoints.ExpiryMargin
                : clock.GetUtcNow().AddHours(1);
            return (token, expiresAt);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new InvalidOperationException("无人农机平台登录超时");
        }
        catch (JsonException)
        {
            throw new InvalidOperationException("无人农机平台登录响应不是有效 JSON");
        }
        catch (HttpRequestException ex)
        {
            logger.LogError(ex, "无人农机平台登录请求失败({BaseUrl})", baseUrl);
            throw new InvalidOperationException("无人农机平台登录请求失败,请检查平台地址与网络");
        }
    }
}
