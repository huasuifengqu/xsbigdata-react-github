using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using System.Security.Claims;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Features.Alerts;

/// <summary>
/// 告警实时推送 Hub:纯服务端推送,无客户端可调方法。
/// 认证:Cookie 方案下 negotiate/WS 握手浏览器自动带 XS.Auth,MapHub 处挂 alertEvent:list 策略。
/// 安全审查 H-2(2026-09-10):连接时按操作者数据范围入组——ScopeAll 入 base:all,否则逐个关联基地
/// 入 base:{id};所有连接都入 base:0(全域告警,如 Sync/AgriMachine 的 baseId=0 事件)。
/// 推送按基地定向,完整载荷不再无差别下发(此前 Clients.All 泄露跨基地设备名/读数/阈值)。
/// 注:组员身份取连接建立时的范围快照;停用/改密/角色收权/基地收权均轮换安全戳,HTTP 侧由
/// SessionValidator 在下一个请求踢下线,SignalR 重连时重新走 OnConnectedAsync 解析。建连后不再有
/// HTTP 请求,Cookie 回查覆盖不到常驻连接——由 AlertConnectionGuard 按会话回查同款间隔对库重新
/// 校验(比对安全戳),失效连接摘组并通知下线,收权即摘窗口由此闭合。
/// </summary>
[Authorize]
public sealed class AlertHub(ILogger<AlertHub> logger) : Hub
{
    /// <summary>新告警事件推送(载荷 AlertPushed)。</summary>
    public const string AlertMethod = "ALERT";

    /// <summary>标读后广播最新未读数(载荷 int)。</summary>
    public const string ReadMethod = "ALERT_READ";

    /// <summary>会话吊销通知(载荷无;前端跳登录,数据面已由守卫摘组切断)。</summary>
    public const string RevokedMethod = "SESSION_REVOKED";

    /// <summary>全域范围组(ScopeAll 用户);基地事件按 baseId 定向时始终附带,保证全域账号可见。</summary>
    public const string GroupAll = "base:all";

    /// <summary>全域告警组(baseId=0 的无归属事件);所有连接一律入组。</summary>
    public const string GroupGlobal = "base:0";

    /// <summary>基地 id → 组名(与前端无关,仅服务端定向用)。</summary>
    public static string GroupForBase(int baseId) => $"base:{baseId}";

    public override async Task OnConnectedAsync()
    {
        // OnConnectedAsync 拿 Scoped 服务走连接 HttpContext 的 RequestServices(WebSocket 传输下
        // 连接即建连请求的作用域,Scoped 解析结果随连接存活,正合"连接期范围快照"语义)
        var scope = await Context.GetHttpContext()!.RequestServices
            .GetRequiredService<DataScopeContext>()
            .GetAsync(Context.ConnectionAborted);

        var groups = new List<string>();
        if (scope.ScopeAll)
        {
            groups.Add(GroupAll);
            await Groups.AddToGroupAsync(Context.ConnectionId, GroupAll);
        }
        else
        {
            foreach (var baseId in scope.AllowedBaseIds)
            {
                groups.Add(GroupForBase(baseId));
                await Groups.AddToGroupAsync(Context.ConnectionId, GroupForBase(baseId));
            }
        }

        groups.Add(GroupGlobal);
        await Groups.AddToGroupAsync(Context.ConnectionId, GroupGlobal);

        // 登记会话事实(用户/安全戳/所入组)到 Infrastructure 注册表,供 AlertConnectionGuard 周期回查
        var principal = Context.User;
        AlertConnectionRegistry.Connections[Context.ConnectionId] = new AlertConnectionRegistration(
            int.TryParse(principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) ? userId : 0,
            principal is null ? string.Empty : AuthSession.StampOf(principal) ?? string.Empty,
            [.. groups],
            Environment.TickCount64);

        logger.LogInformation("告警推送连接建立 {ConnectionId},ScopeAll={ScopeAll},基地数={BaseCount}",
            Context.ConnectionId, scope.ScopeAll, scope.AllowedBaseIds.Count);
        await base.OnConnectedAsync();
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        AlertConnectionRegistry.Connections.TryRemove(Context.ConnectionId, out _);
        logger.LogInformation("告警推送连接断开 {ConnectionId}", Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }
}

/// <summary>新告警推送载荷:事件行(与列表行同形状)+ 触发来源(auto 周期评估/manual 手动)。</summary>
/// <summary>审查 X-16(2026-09-09):source 收敛为具名常量(前端 signalr.ts 的 'auto'|'manual' 联合类型与之互指),不再散落自由字符串。</summary>
public sealed record AlertPushed(AlertEventRow Event, string Source);

/// <summary>告警推送来源(auto=评估器自动轮询,manual=页面手动触发评估)。</summary>
public static class AlertPushSources
{
    public const string Auto = "auto";
    public const string Manual = "manual";
}
