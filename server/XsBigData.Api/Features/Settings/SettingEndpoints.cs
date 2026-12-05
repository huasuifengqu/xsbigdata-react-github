using System.Globalization;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.System;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Settings;

/// <summary>
/// 外部服务设置:9930/虫情/华测等第三方服务地址运行期可维护(用户决策 2026-08-28:
/// 沿用外部采集/BI 服务,管理界面配地址,本项目完善后再考虑内建分析)。
/// 代理端点让前端只调相对路径:内网地址不暴露、无跨域、地址改动不用重新发布前端。
/// </summary>
public static class SettingEndpoints
{
    /// <summary>外部服务键(配在 system_settings 表,代理端点按服务名寻址)。</summary>
    public static class ExternalKeys
    {
        public const string Bi9930 = "external.bi9930";
        public const string Insect = "external.insect";
        public const string Huace = "external.huace";

        /// <summary>紫泉综合能源 SaaS(电力大屏数据主人,新系统仅代理转发,见 CONTEXT.md)。</summary>
        public const string Power = "external.power";
    }

    /// <summary>地图服务键:影像提供方三选一 + 各家密钥(JS API 密钥随 SDK URL 出现于前端属行业常态,防护靠各家配额/域名白名单)。</summary>
    public static class MapKeys
    {
        public const string Provider = "map.provider";
        public const string KeyTencent = "map.key.tencent";
        public const string KeyBaidu = "map.key.baidu";
        public const string KeyGaode = "map.key.gaode";

        public static readonly string[] SupportedProviders = ["tencent", "baidu", "gaode"];
    }

    // A-P2-15:HttpClient 名称提为共享常量(与 Program.cs 共用,见 Infrastructure/ExternalServices.cs)
    static SettingEndpoints()
    {
        // 注册 Windows 代码页提供程序:让 Encoding.GetEncoding("gbk") 等可用(代理响应体按 charset 解码)
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
    }

    private const string ProxyHttpClientName = ExternalServices.ProxyHttpClientName;

    // 审查修复 2026-10-07 Q-4:原 ReadCappedBodyAsync / MaxResponseBytes 已下沉
    // Infrastructure/HttpBodyReader(消除 Infrastructure→Features 反向依赖),此处不再承载

    private static readonly TimeSpan ProxyTimeout = TimeSpan.FromSeconds(15);

    public static IEndpointRouteBuilder MapSettingEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/settings").WithTags("系统设置");

        // 安全审查 L3(用户已拍板:按报告差异化):external 泄露内网服务地址,收紧为仅 systemSetting:manage 可见;
        // map 的 JS API key 本就随 SDK 下发到浏览器(靠配额/域名白名单防护),但读取仍按业务消费方收敛(见下 L-17)
        group.MapGet("/external", GetExternalAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope<ExternalSettings>();
        group.MapPut("/external", PutExternalAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope();
        // 安全审查 L-17(2026-10-07):三家具 Key 不再"仅登录"可读,收敛为业务消费方任一权限
        //(大屏 screen:view 或系统设置 systemSetting:manage);复用下拉复合策略同款 RequireClaim
        // 多值 OR 口径,消费方固定两类,直接内联注册不再单设命名策略
        group.MapGet("/map", GetMapAsync)
            .RequireAuthorization(p => p.RequireClaim(
                AppPermissions.ClaimType, AppPermissions.ScreenView, AppPermissions.SystemSettingManage))
            .ProducesEnvelope<MapSettings>();
        group.MapPut("/map", PutMapAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope();
        // 审查 XS-NET-03:通用 catch-all 代理不再暴露——唯一消费方是设置页连通性测试,
        // 收敛为固定 probe 端点(无调用方路径/查询,systemSetting:manage 权限),消除 confused-deputy 面
        group.MapGet("/proxy/{service}/probe", ProbeAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope<ProxyProbeResult>();
        // 口令策略配置(密码方案批次 3):自定义违禁词原文回显/全量保存;词表是安全边界的一部分
        // (弱口令判据),与 external 同档仅 systemSetting:manage 可见可维护
        group.MapGet("/password-policy", GetPasswordPolicyAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope<PasswordPolicySettings>();
        group.MapPut("/password-policy", PutPasswordPolicyAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope();
        // 园区公告(轻量版):工作台公告栏对全体登录用户可读,维护收敛到 systemSetting:manage
        group.MapGet("/notices", GetNoticesAsync).RequireAuthorization()
            .ProducesEnvelope<IReadOnlyList<NoticeItem>>();
        group.MapPut("/notices", PutNoticesAsync).RequirePermission(AppPermissions.SystemSettingManage)
            .ProducesEnvelope();

        return app;
    }

    /// <summary>地图服务配置(前端地图加载器按 provider 取对应 key 动态加载 SDK)。</summary>
    public sealed record MapSettings(string? Provider, string? KeyTencent, string? KeyBaidu, string? KeyGaode);

    /// <summary>外部服务连通性探测结果(upstreamStatus 携带上游状态码;超时/连接失败走 502 错误档,不在成功载荷里)。</summary>
    public sealed record ProxyProbeResult(bool Reachable, int? UpstreamStatus);

    /// <summary>按键集批量读取设置(A-P2-6:两处读/两处写结构原先各写一遍;internal 供无人农机配置端点复用)。</summary>
    internal static async Task<Dictionary<string, string?>> ReadSettingsAsync(
        XsBigDataDbContext db, IReadOnlyCollection<string> keys, CancellationToken ct) =>
        await db.SystemSettings.AsNoTracking()
            .Where(s => keys.Contains(s.Key))
            .ToDictionaryAsync(s => s.Key, s => s.Value, ct);

    /// <summary>
    /// 批量 upsert:值非空新增/更新,值为空删除(清空 = 未配置)。
    /// 审查 2026-09-08 A-11:①按键集一次查询(原逐键往返);②改名 Stage 并移除内部 SaveChanges——
    /// 原实现会把调用方 DbContext 上尚未提交的变更一并提交;并发编辑冲突由 xmin 行版本映射
    /// (见 XsBigDataDbContext)抛 DbUpdateConcurrencyException,全局处理器统一转 409。
    /// 调用方负责在合适时机 SaveChangesAsync。
    /// </summary>
    internal static async Task StageSettingsAsync(
        XsBigDataDbContext db, HttpContext http, IReadOnlyList<(string Key, string? Value)> entries, CancellationToken ct)
    {
        var keys = entries.Select(e => e.Key).ToList();
        var existing = await db.SystemSettings
            .Where(s => keys.Contains(s.Key))
            .ToDictionaryAsync(s => s.Key, ct);

        foreach (var (key, value) in entries)
        {
            if (!existing.TryGetValue(key, out var row))
            {
                if (value is null)
                {
                    continue;
                }

                db.SystemSettings.Add(new SystemSetting
                {
                    Key = key,
                    Value = value,
                    UpdaterId = http.User.CurrentUserId,
                    UpdateTime = Infrastructure.BeijingClock.Now,
                });
            }
            else if (value is null)
            {
                db.SystemSettings.Remove(row);
            }
            else
            {
                row.Value = value;
                row.UpdaterId = http.User.CurrentUserId;
                row.UpdateTime = Infrastructure.BeijingClock.Now;
            }
        }
    }

    /// <summary>由 entries 生成审计明细:列出已配置项的中文标签,避免文案与键集漂移。</summary>
    private static string DescribeEntries(IReadOnlyList<(string Key, string? Value)> entries, IReadOnlyDictionary<string, string> labels) =>
        string.Join("/", entries
            .Where(e => e.Value is not null)
            .Select(e => labels.GetValueOrDefault(e.Key, e.Key))
            .DefaultIfEmpty("均未配置"));

    private static async Task<MapSettings> ReadMapAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var rows = await ReadSettingsAsync(db,
            [MapKeys.Provider, MapKeys.KeyTencent, MapKeys.KeyBaidu, MapKeys.KeyGaode], ct);
        return new MapSettings(
            rows.GetValueOrDefault(MapKeys.Provider),
            rows.GetValueOrDefault(MapKeys.KeyTencent),
            rows.GetValueOrDefault(MapKeys.KeyBaidu),
            rows.GetValueOrDefault(MapKeys.KeyGaode));
    }

    private static async Task<IResult> GetMapAsync(XsBigDataDbContext db, CancellationToken ct) =>
        Results.Ok(ApiResponse<MapSettings>.Ok(await ReadMapAsync(db, ct)));

    private static async Task<IResult> PutMapAsync(
        MapSettings req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var provider = Normalize(req.Provider);
        if (provider is not null && !MapKeys.SupportedProviders.Contains(provider))
        {
            return Results.Ok(ApiResponse<object>.Fail($"不支持的地图提供方:{provider}(可选 tencent/baidu/gaode)"));
        }

        // upsert 四键;清空 = 删除(未配置)
        var entries = new (string Key, string? Value)[]
        {
            (MapKeys.Provider, provider),
            (MapKeys.KeyTencent, Normalize(req.KeyTencent)),
            (MapKeys.KeyBaidu, Normalize(req.KeyBaidu)),
            (MapKeys.KeyGaode, Normalize(req.KeyGaode)),
        };

        await StageSettingsAsync(db, http, entries, ct);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "系统设置",
            $"更新了地图服务配置(提供方:{provider ?? "未选择"};密钥:{DescribeEntries(entries, MapKeyLabels)})");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    /// <summary>外部服务地址(前端设置页表单形状)。</summary>
    public sealed record ExternalSettings(string? Bi9930, string? Insect, string? Huace, string? Power);

    /// <summary>
    /// 口令策略配置回显/保存表单(密码方案批次 3):自定义违禁词原文(多行文本,每行一词),
    /// 未配置为 null。录入规则与归一化口径见 <see cref="Infrastructure.PasswordDenyList.ParseCustomTokens"/>;
    /// 策略本身(长度/字符类)当前为代码常量,仅词表可运行期配置。
    /// </summary>
    public sealed record PasswordPolicySettings(string? CustomDenyTokens);

    /// <summary>口令策略配置回显:返回库存原文(保存时已归一化为小写、每行一词)。</summary>
    private static async Task<IResult> GetPasswordPolicyAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var rows = await ReadSettingsAsync(db, [PasswordPolicySetting.CustomDenyTokensKey], ct);
        return Results.Ok(ApiResponse<PasswordPolicySettings>.Ok(
            new(rows.GetValueOrDefault(PasswordPolicySetting.CustomDenyTokensKey))));
    }

    /// <summary>
    /// 口令策略配置保存(密码方案批次 3):全量走 <see cref="PasswordDenyList.ParseCustomTokens"/>
    /// 校验——非法词条/超限回业务失败中文文案不落库;合法则归一化(小写去重、每行一词)后经
    /// 既有 StageSettingsAsync 保存(空值删行 = 清空恢复仅内置词表的默认),审计沿用系统设置文案风格。
    /// </summary>
    private static async Task<IResult> PutPasswordPolicyAsync(
        PasswordPolicySettings req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        // 入库前全量校验(对齐外部地址 ValidateExternalUrl 的写入侧闸位):归一化后的词表才是可信存储形态
        if (PasswordDenyList.ParseCustomTokens(req.CustomDenyTokens, out var tokens) is { } error)
        {
            return Results.Ok(ApiResult.Fail(error));
        }

        var stored = tokens.Count > 0 ? string.Join('\n', tokens) : null;
        var entries = new (string Key, string? Value)[]
        {
            (PasswordPolicySetting.CustomDenyTokensKey, stored),
        };

        await StageSettingsAsync(db, http, entries, ct);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "系统设置",
            $"更新了密码策略配置(自定义违禁词:{(stored is null ? "已清空,恢复默认词表" : $"{tokens.Count} 个词条")})");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    /// <summary>
    /// 园区公告条目(轻量版:工作台公告栏 + 系统设置页维护;整表存 SystemSetting 单键 JSON,
    /// 不建独立模块/菜单/权限,公告内容非敏感,读取放开到全体登录用户)。
    /// </summary>
    public sealed record NoticeItem(string Title, string Content, string Date);

    /// <summary>园区公告全量保存入参(整表覆盖,与口令策略同款"全量替换"口径)。</summary>
    public sealed record NoticeListRequest(IReadOnlyList<NoticeItem>? Items);

    /// <summary>园区公告存储键(值 = NoticeItem 列表的 JSON;空列表 = 删除该键 = 无公告)。</summary>
    private const string NoticeItemsKey = "notice.items";

    private const int NoticeMaxCount = 20;
    private const int NoticeTitleMaxLength = 100;
    private const int NoticeContentMaxLength = 2000;

    private static readonly JsonSerializerOptions NoticeJsonOptions = new(JsonSerializerDefaults.Web);

    /// <summary>园区公告读取:未配置/存量脏 JSON 一律回落空列表(不阻断工作台)。</summary>
    private static async Task<IResult> GetNoticesAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var rows = await ReadSettingsAsync(db, [NoticeItemsKey], ct);
        return Results.Ok(ApiResponse<IReadOnlyList<NoticeItem>>.Ok(ParseNotices(rows.GetValueOrDefault(NoticeItemsKey))));
    }

    private static IReadOnlyList<NoticeItem> ParseNotices(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return [];
        }

        try
        {
            return JsonSerializer.Deserialize<List<NoticeItem>>(raw, NoticeJsonOptions) ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    /// <summary>园区公告保存:条数/标题/正文长度与日期格式入库前全量校验,空列表 = 清空。</summary>
    private static async Task<IResult> PutNoticesAsync(
        NoticeListRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var items = req.Items ?? [];
        if (items.Count > NoticeMaxCount)
        {
            return Results.Ok(ApiResult.Fail($"公告最多 {NoticeMaxCount} 条"));
        }

        var normalized = new List<NoticeItem>(items.Count);
        foreach (var item in items)
        {
            var title = Normalize(item.Title);
            if (title is null)
            {
                return Results.Ok(ApiResult.Fail("公告标题不能为空"));
            }

            if (title.Length > NoticeTitleMaxLength)
            {
                return Results.Ok(ApiResult.Fail($"公告标题不能超过 {NoticeTitleMaxLength} 字"));
            }

            var content = item.Content?.Trim() ?? string.Empty;
            if (content.Length > NoticeContentMaxLength)
            {
                return Results.Ok(ApiResult.Fail($"公告正文不能超过 {NoticeContentMaxLength} 字"));
            }

            var date = Normalize(item.Date);
            if (date is null
                || !DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            {
                return Results.Ok(ApiResult.Fail($"公告日期格式应为 yyyy-MM-dd:{item.Date}"));
            }

            normalized.Add(new NoticeItem(title, content, date));
        }

        var stored = normalized.Count > 0 ? JsonSerializer.Serialize(normalized, NoticeJsonOptions) : null;
        await StageSettingsAsync(db, http, [(NoticeItemsKey, stored)], ct);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "系统设置",
            $"更新了园区公告({normalized.Count} 条)");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    private static async Task<ExternalSettings> ReadExternalAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var rows = await ReadSettingsAsync(db,
            [ExternalKeys.Bi9930, ExternalKeys.Insect, ExternalKeys.Huace, ExternalKeys.Power], ct);
        return new ExternalSettings(
            rows.GetValueOrDefault(ExternalKeys.Bi9930),
            rows.GetValueOrDefault(ExternalKeys.Insect),
            rows.GetValueOrDefault(ExternalKeys.Huace),
            rows.GetValueOrDefault(ExternalKeys.Power));
    }

    private static async Task<IResult> GetExternalAsync(XsBigDataDbContext db, CancellationToken ct) =>
        Results.Ok(ApiResponse<ExternalSettings>.Ok(await ReadExternalAsync(db, ct)));

    private static async Task<IResult> PutExternalAsync(
        ExternalSettings req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        // upsert 三个键;清空输入 = 删除该键(视为未配置)
        var entries = new (string Key, string? Value)[]
        {
            (ExternalKeys.Bi9930, Normalize(req.Bi9930)),
            (ExternalKeys.Insect, Normalize(req.Insect)),
            (ExternalKeys.Huace, Normalize(req.Huace)),
            (ExternalKeys.Power, Normalize(req.Power)),
        };

        // 原报告第 6 条:入库前校验地址格式。此前什么都能存(含 file:// / 相对串),代理会原样发起请求
        foreach (var (_, value) in entries)
        {
            if (ValidateExternalUrl(value) is { } error)
            {
                return Results.Ok(ApiResult.Fail(error));
            }
        }

        await StageSettingsAsync(db, http, entries, ct);
        // 审计文案由 entries 生成(A-P2-6):已配置项标签取自 entries,避免与键集漂移
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "系统设置",
            $"更新了外部服务地址({DescribeEntries(entries, ExternalKeyLabels)})");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    /// <summary>审计文案用的键-中文标签映射(与 ExternalKeys/MapKeys 同步维护)。</summary>
    private static readonly IReadOnlyDictionary<string, string> ExternalKeyLabels = new Dictionary<string, string>
    {
        [ExternalKeys.Bi9930] = "9930",
        [ExternalKeys.Insect] = "虫情",
        [ExternalKeys.Huace] = "华测",
        [ExternalKeys.Power] = "紫泉电力",
    };

    private static readonly IReadOnlyDictionary<string, string> MapKeyLabels = new Dictionary<string, string>
    {
        [MapKeys.Provider] = "提供方",
        [MapKeys.KeyTencent] = "腾讯key",
        [MapKeys.KeyBaidu] = "百度key",
        [MapKeys.KeyGaode] = "高德key",
    };

    /// <summary>按服务名解析配置的 base url。IsKnown=false 为未知名服务,否则 BaseUrl 可为空(未配置)。</summary>
    private static async Task<(bool IsKnown, string? BaseUrl)> ResolveBaseUrlAsync(
        string service, XsBigDataDbContext db, CancellationToken ct)
    {
        var key = service switch
        {
            "bi9930" => ExternalKeys.Bi9930,
            "power" => ExternalKeys.Power,
            "insect" => ExternalKeys.Insect,
            "huace" => ExternalKeys.Huace,
            _ => null,
        };
        if (key is null)
        {
            return (false, null);
        }

        return (true, (await db.SystemSettings.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Key == key, ct))?.Value);
    }

    /// <summary>
    /// 外部服务连通性探测(审查 XS-NET-03:自通用 catch-all 代理收敛而来):固定 GET 配置地址根路径,
    /// 不接受调用方路径与查询——彻底消除"登录用户借系统代理任意读上游路径"的 confused-deputy 面;
    /// 仅系统设置维护者可用。拿到任意 HTTP 响应即视为可达(回传上游状态码),连接失败/超时回 502。
    /// </summary>
    private static async Task<IResult> ProbeAsync(
        string service, XsBigDataDbContext db, IHttpClientFactory factory,
        ILoggerFactory loggerFactory, CancellationToken ct)
    {
        var logger = loggerFactory.CreateLogger(typeof(SettingEndpoints).FullName!);

        var (isKnown, baseUrl) = await ResolveBaseUrlAsync(service, db, ct);
        if (!isKnown)
        {
            return Results.NotFound(ApiResponse<ProxyProbeResult>.Fail($"未知的外部服务:{service}"));
        }

        if (string.IsNullOrWhiteSpace(baseUrl))
        {
            return Results.NotFound(ApiResponse<ProxyProbeResult>.Fail($"外部服务 {service} 未配置地址"));
        }

        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var baseUri)
            || baseUri.Scheme is not ("http" or "https"))
        {
            return Results.Json(ApiResponse<ProxyProbeResult>.Fail($"外部服务 {service} 的地址无效"),
                statusCode: StatusCodes.Status502BadGateway);
        }

        var client = factory.CreateClient(ProxyHttpClientName);
        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(ProxyTimeout);
        try
        {
            using var response = await client.GetAsync(baseUri, timeoutCts.Token);
            // 审查 S-1:代理客户端已禁自动重定向,3xx 不跟随但同样证明"主机可达"
            logger.LogInformation("外部服务 {Service} 连通性探测:{StatusCode}", service, (int)response.StatusCode);
            return Results.Ok(ApiResponse<ProxyProbeResult>.Ok(new ProxyProbeResult(true, (int)response.StatusCode)));
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return Results.Json(ApiResponse<ProxyProbeResult>.Fail($"外部服务 {service} 响应超时"),
                statusCode: StatusCodes.Status502BadGateway);
        }
        catch (Exception ex)
        {
            // 上游地址/DNS/套接字细节只进服务端日志
            logger.LogWarning(ex, "外部服务 {Service} 连通性探测失败", service);
            return Results.Json(ApiResponse<ProxyProbeResult>.Fail($"无法连接到外部服务 {service}"),
                statusCode: StatusCodes.Status502BadGateway);
        }
    }

    /// <summary>去首尾空白;空串视为未配置(null)。(internal 供无人农机配置端点复用)</summary>
    internal static string? Normalize(string? value)
    {
        var trimmed = value?.Trim();
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    /// <summary>
    /// 外部地址使用侧兜底复查(2026-09-28 攻击面审查 B9):写入侧 <see cref="ValidateExternalUrl"/>
    /// 只能管住走设置页的合法写入,直写 system_settings 表的路径(DB 凭据泄露/别处注入/内部误操作)
    /// 可把上游地址换成私网/云元数据——普通 screen:view 账号访问消费端点即让服务器向内网发起
    /// 请求并回读部分响应,比 /probe(不透传响应体)危害高一档。全部外部调用消费点(电力 BI、
    /// 农联网、农机令牌)发起请求前统一断言,命中保留地址即抛由全局异常处理器收敛(对外与上游
    /// 不可用同形,不回传细节)。与 AllowAutoRedirect=false、8MB 响应上限共同构成三层纵深;
    /// DNS rebinding 局限同 ValidateExternalUrl 注释记录在案。
    /// </summary>
    internal static void AssertNotReservedHost(string? url)
    {
        if (!string.IsNullOrWhiteSpace(url)
            && Uri.TryCreate(url, UriKind.Absolute, out var uri)
            && IsReservedHost(uri.Host))
        {
            throw new InvalidOperationException("配置的外部服务地址指向内网/保留地址,已拒绝出站请求");
        }
    }

    /// <summary>
    /// 校验外部服务地址(安全审查原报告第 6 条 + M-5,2026-09-10):必须是绝对 http/https URI
    /// 且带主机名,且不得指向私网/保留地址——否则持 systemSetting:manage 者可把 external 指向
    /// http://169.254.169.254 或 http://127.0.0.1:6379,借 /probe 与回传解析探测内网/云元数据。
    /// IP 字面量直接比对保留网段;localhost 系主机名一并拒绝。
    /// 已知局限(记录在案):DNS 名称解析出私网 IP(含 rebinding)不在静态校验能力内,
    /// 由"高权限专用 + AllowAutoRedirect=false + /probe 不透传响应体"既有缓解兜底。
    /// 返回错误文案,null 表示通过(含"未配置"情况)。(internal 供无人农机配置端点复用)
    /// </summary>
    internal static string? ValidateExternalUrl(string? url)
    {
        if (url is null)
        {
            return null;
        }

        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)
            || uri.Scheme is not ("http" or "https")
            || string.IsNullOrWhiteSpace(uri.Host))
        {
            return $"外部服务地址格式无效:{url}(必须是 http:// 或 https:// 开头的完整地址)";
        }

        if (IsReservedHost(uri.Host))
        {
            return $"外部服务地址不允许指向内网/保留地址:{url}(上游必须是业务系统的公网或办公网地址)";
        }

        return null;
    }

    /// <summary>M-5:主机是否落在私网/保留网段或 localhost 系主机名。</summary>
    private static bool IsReservedHost(string host)
    {
        var normalized = host.Trim('[', ']').ToLowerInvariant();

        // localhost 系(loopback 惯用名,.localhost 为 RFC 6761 保留 TLD)
        if (normalized is "localhost" or "0.0.0.0"
            || normalized.EndsWith(".localhost", StringComparison.Ordinal))
        {
            return true;
        }

        if (!System.Net.IPAddress.TryParse(normalized, out var ip))
        {
            return false; // 普通 DNS 名称:静态校验不解析(局限见 ValidateExternalUrl 注释)
        }

        // IPv4-mapped IPv6(::ffff:10.0.0.1)先还原成 IPv4 再判
        if (ip.IsIPv4MappedToIPv6)
        {
            ip = ip.MapToIPv4();
        }

        return ip.AddressFamily switch
        {
            System.Net.Sockets.AddressFamily.InterNetwork => IsReservedIPv4(ip),
            System.Net.Sockets.AddressFamily.InterNetworkV6 => IsReservedIPv6(ip),
            _ => true,
        };

        static bool IsReservedIPv4(System.Net.IPAddress ip)
        {
            var b = ip.GetAddressBytes();
            return b[0] is 0 or 10 or 127                                  // 0.0.0.0/8、10/8、127/8
                || (b[0] == 100 && b[1] is >= 64 and <= 127)               // 100.64/10 CGNAT
                || (b[0] == 169 && b[1] == 254)                            // 169.254/16 链路本地(含云元数据)
                || (b[0] == 172 && b[1] is >= 16 and <= 31)                // 172.16/12
                || (b[0] == 192 && b[1] == 168);                           // 192.168/16
        }

        static bool IsReservedIPv6(System.Net.IPAddress ip)
        {
            if (ip.Equals(System.Net.IPAddress.IPv6Loopback) || ip.Equals(System.Net.IPAddress.IPv6Any))
            {
                return true;
            }

            var b = ip.GetAddressBytes();
            return b[0] == 0xfe && (b[1] & 0xc0) == 0x80                   // fe80::/10 链路本地
                || (b[0] & 0xfe) == 0xfc;                                  // fc00::/7 ULA(私网)
        }
    }
}
