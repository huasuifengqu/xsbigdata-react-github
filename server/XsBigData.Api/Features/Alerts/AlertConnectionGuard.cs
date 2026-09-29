using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Alerts;

/// <summary>
/// 告警连接的会话守卫:WebSocket 建连后不再产生 HTTP 请求,Cookie 的周期回查
/// (SessionValidator)对常驻连接不生效——被停用/改密/收权的账号只要保持页面打开,
/// 就能无限期继续接收旧数据范围的完整告警载荷。
/// 建连时由 AlertHub 登记 (userId, 安全戳, 所入组),本服务按与 Cookie 回查相同的间隔
/// 重新对库校验:失效连接先摘出全部组(数据面即刻切断),再通知前端跳登录;
/// 登记项同时受绝对会话上限约束(超龄等同失效,兼作异常场景下注册表的自我清理)。
/// </summary>
public sealed class AlertConnectionGuard(
    IServiceScopeFactory scopeFactory,
    IHubContext<AlertHub> hubContext,
    IOptions<AuthOptions> authOptions,
    ILogger<AlertConnectionGuard> logger) : BackgroundService
{
    /// <summary>连接 id → 登记信息(建连写入 / 断开移除 / 守卫清理)。</summary>
    internal static readonly ConcurrentDictionary<string, AlertConnectionRegistration> Connections = new();

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // 与 Cookie 会话回查同频(AuthOptions 语义:0 = 每请求回查,此处下限 1 分钟)
        var interval = TimeSpan.FromMinutes(Math.Max(1, authOptions.Value.ValidationIntervalMinutes));
        using var timer = new PeriodicTimer(interval);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                // 轮内兜底(审查 N2):异常不得穿透 ExecuteAsync——.NET 10 默认
                // BackgroundServiceExceptionBehavior.StopHost,一次 DB 抖动即拖停整个 API
                try
                {
                    await SweepAsync(stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    logger.LogError(ex, "告警连接守卫巡检轮执行失败,下一轮重试");
                }
            }
        }
        catch (OperationCanceledException)
        {
            // 停机取消,正常退出
        }
    }

    /// <summary>internal:守卫语义(失效摘组/超龄等同失效/异常回填)由测试直调单轮断言。</summary>
    internal async Task SweepAsync(CancellationToken ct)
    {
        var entries = Connections.ToArray();
        if (entries.Length == 0)
        {
            return;
        }

        var options = authOptions.Value;
        var absoluteLimitMs = (long)TimeSpan.FromHours(options.AbsoluteSessionHours).TotalMilliseconds;
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var userIds = entries.Select(e => e.Value.UserId).Distinct().ToList();
        var users = await db.Users.AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.State, u.SecurityStamp })
            .ToDictionaryAsync(u => u.Id, ct);

        foreach (var (connectionId, registration) in entries)
        {
            // 与 SessionValidator 同口径:账号删除/停用/安全戳轮换即失效;超绝对会话上限等同失效
            var expiredByAge = options.AbsoluteSessionHours > 0
                && Environment.TickCount64 - registration.ConnectedAtTickMs > absoluteLimitMs;
            var valid = !expiredByAge
                && users.TryGetValue(registration.UserId, out var user)
                && user.State
                && string.Equals(user.SecurityStamp, registration.SecurityStamp, StringComparison.Ordinal);
            if (valid)
            {
                continue;
            }

            try
            {
                foreach (var group in registration.Groups)
                {
                    await hubContext.Groups.RemoveFromGroupAsync(connectionId, group, ct);
                }

                // 组摘除后数据面已切断;再通知前端跳登录,不依赖该用户的下一次 HTTP 请求兜底
                await hubContext.Clients.Client(connectionId).SendAsync(AlertHub.RevokedMethod, ct);
                // 全部摘除成功才移除登记:删除即"处理完毕"标记,防重复通知
                Connections.TryRemove(connectionId, out _);
                logger.LogInformation("告警连接会话失效,已摘除(连接 {ConnectionId},用户 {UserId})",
                    connectionId, registration.UserId);
            }
            catch (Exception ex)
            {
                // 异常回填(审查 N3):摘组中途失败若连登记一起删,组残留且永不再查——
                // 回填为"必失效"刻度,下一轮 expiredByAge 必然命中重试(连接已断开时同样自然收敛清空)
                Connections[connectionId] = registration with { ConnectedAtTickMs = long.MinValue };
                logger.LogWarning(ex, "告警失效连接清理异常(连接 {ConnectionId}),下一轮重试", connectionId);
            }
        }
    }
}

/// <summary>连接登记项:守卫判定所需的最小会话事实(刻度取单调时钟,不受对时影响)。</summary>
public sealed record AlertConnectionRegistration(int UserId, string SecurityStamp, string[] Groups, long ConnectedAtTickMs);
