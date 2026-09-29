using System.Threading.RateLimiting;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 安全审查 S4 组合限位器回归:固定窗口(60 次/分)与并发闸(4)两个维度都必须独立生效。
/// 缘起:框架 RateLimitingMiddleware 每端点只读一个 EnableRateLimitingAttribute,链式两次
/// RequireRateLimiting 会静默丢弃前者——双维度必须收敛为单一组合限位器,本测试钉死其语义。
/// </summary>
public class AdminRateLimiterTests
{
    [Fact]
    public void 组合限位器并发维度生效_持有4租约后第5个被拒()
    {
        using var limiter = new Infrastructure.AdminRateLimiter.WriteHeavyRateLimiter();
        var held = new List<RateLimitLease>();
        try
        {
            for (var i = 0; i < 4; i++)
            {
                var lease = limiter.AttemptAcquire();
                Assert.True(lease.IsAcquired, $"第 {i + 1} 个租约应获取成功(并发上限 4)");
                held.Add(lease);
            }

            Assert.False(limiter.AttemptAcquire().IsAcquired, "并发持有满 4 后第 5 个请求应被并发闸拒绝");
        }
        finally
        {
            foreach (var lease in held)
            {
                lease.Dispose();
            }
        }
    }

    [Fact]
    public void 组合限位器固定窗口维度生效_快速消费60次后第61次被拒()
    {
        using var limiter = new Infrastructure.AdminRateLimiter.WriteHeavyRateLimiter();
        // 顺序取用即还(模拟 60 个完成请求):并发闸不构成约束,固定窗口计数耗尽
        for (var i = 0; i < 60; i++)
        {
            using var lease = limiter.AttemptAcquire();
            Assert.True(lease.IsAcquired, $"第 {i + 1} 次请求应在固定窗口(60/分)内放行");
        }

        // 第 61 次:并发限位器空闲(已归还),拒绝只能来自固定窗口维度
        Assert.False(limiter.AttemptAcquire().IsAcquired, "固定窗口 60 次/分耗尽后应被拒绝(并发闸此时空闲)");

        // 释放后过窗不再验(固定窗口按墙钟推进),但失败租约应携带 RetryAfter 元数据供 429 响应头
        // (不强制断言元数据存在——FixedWindowRateLimiter 版本间元数据形态有差异,拒绝语义已钉死)
    }

    [Fact]
    public void 组合限位器_并发租约释放后窗口内可继续获取()
    {
        using var limiter = new Infrastructure.AdminRateLimiter.WriteHeavyRateLimiter();
        var held = new List<RateLimitLease>();
        for (var i = 0; i < 4; i++)
        {
            held.Add(limiter.AttemptAcquire());
        }

        foreach (var lease in held)
        {
            lease.Dispose();
        }

        // 并发闸归还后,同一固定窗口内仍可继续获取(限制的是"同时并发"而非"累计次数"维度)
        using var retry = limiter.AttemptAcquire();
        Assert.True(retry.IsAcquired, "并发租约全部归还后应可继续获取(窗口未耗尽)");
    }
}
