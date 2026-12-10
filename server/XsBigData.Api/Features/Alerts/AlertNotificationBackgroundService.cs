using Microsoft.Extensions.Options;
using XsBigData.Api.Infrastructure.Alerting;

namespace XsBigData.Api.Features.Alerts;

/// <summary>
/// 告警通知派发调度(审查修复 2026-12-10 P2-1):独立于评估周期,按
/// <see cref="AlertNotifyOptions.DispatchIntervalSeconds"/> 轮询领取到期任务并发送。
/// 评估只负责落任务,发送由本服务承担——两者解耦后,评估锁不再被通知耗时拖住,
/// 通知失败也不会反过来影响评估。
/// 启动即先跑一轮(消化停机期间积压与租约过期任务),之后周期循环;异常捕获不让循环崩溃。
/// </summary>
public sealed class AlertNotificationBackgroundService(
    IServiceScopeFactory scopeFactory,
    IOptions<AlertNotifyOptions> options,
    ILogger<AlertNotificationBackgroundService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(options.Value.DispatchIntervalSeconds));
        try
        {
            while (true)
            {
                await DispatchOnceAsync(stoppingToken);
                if (!await timer.WaitForNextTickAsync(stoppingToken))
                {
                    break;
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // 停机取消,正常退出
        }
    }

    private async Task DispatchOnceAsync(CancellationToken ct)
    {
        try
        {
            // DbContext 为 Scoped,后台服务内必须自建 scope 取用
            using var scope = scopeFactory.CreateScope();
            var dispatcher = scope.ServiceProvider.GetRequiredService<AlertNotificationDispatcher>();
            var sent = await dispatcher.DispatchOnceAsync(ct);
            if (sent > 0)
            {
                logger.LogInformation("告警通知派发完成,成功发送 {Count} 条", sent);
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            // 本轮失败不回滚已落库的终态:已发送的不重发,未领取的下一轮再领
            logger.LogError(ex, "告警通知派发执行失败,下一周期重试");
        }
    }
}
