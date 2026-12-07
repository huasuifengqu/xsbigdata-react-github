using Microsoft.Extensions.Options;
using XsBigData.Api.Infrastructure.Alerting;

namespace XsBigData.Api.Features.Alerts;

/// <summary>
/// 告警评估调度:启动先跑一轮(消化停机期间的存量读数),之后按 EvaluateIntervalMinutes 周期循环;
/// 每轮独立 scope 取评估服务(评估服务依赖 Scoped DbContext),异常捕获不让循环崩溃。
/// </summary>
public sealed class AlertEvaluationBackgroundService(
    IServiceScopeFactory scopeFactory,
    IOptions<AlertingOptions> options,
    ILogger<AlertEvaluationBackgroundService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(options.Value.EvaluateIntervalMinutes));
        try
        {
            while (true)
            {
                // 启动即先跑一轮,不等第一个间隔
                await EvaluateOnceAsync(stoppingToken);
                if (!await timer.WaitForNextTickAsync(stoppingToken))
                {
                    break;
                }
            }
        }
        catch (OperationCanceledException)
        {
            // 停机取消,正常退出
        }
    }

    private async Task EvaluateOnceAsync(CancellationToken ct)
    {
        try
        {
            // DbContext 为 Scoped,后台服务内必须自建 scope 取用
            using var scope = scopeFactory.CreateScope();
            var evaluator = scope.ServiceProvider.GetRequiredService<AlertEvaluationService>();
            var created = await evaluator.EvaluateAsync(ct);
            if (created > 0)
            {
                logger.LogInformation("告警评估完成,新增 {Count} 条事件", created);
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "告警评估执行失败,下一周期重试");
        }
    }
}
