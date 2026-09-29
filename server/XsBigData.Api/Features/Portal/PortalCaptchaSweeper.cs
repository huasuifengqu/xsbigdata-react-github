using Microsoft.Extensions.Hosting;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 验证码题底后台清扫(审查 XS-PERF-03,2026-09-11):过期项回收从签发热路径移出,
/// 由本 PeriodicTimer 任务周期执行——匿名端点的内存防线不再依赖"下一次签发"触发。
/// 静态题底表单进程一份,后台任务注册一个实例即可。
/// </summary>
public sealed class PortalCaptchaSweeper(ILogger<PortalCaptchaSweeper> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                // 轮内兜底(与 AlertConnectionGuard 同款):清扫异常只记日志,
                // 不穿透 ExecuteAsync(默认 StopHost 会拖停整个 API);下一轮幂等重扫
                try
                {
                    PortalCaptchaService.SweepExpired();
                }
                catch (Exception ex)
                {
                    logger.LogError(ex, "验证码题底清扫轮执行失败,下一轮重试");
                }
            }
        }
        catch (OperationCanceledException)
        {
            // 停机取消,正常退出
        }
    }
}
