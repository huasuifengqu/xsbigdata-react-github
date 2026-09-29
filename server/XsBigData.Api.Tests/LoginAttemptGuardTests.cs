using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// LoginThrottlePolicy 登录失败锁定判定(S-11:计数迁 PG 后的语义真源;失败累加的原子性
/// 由 LoginAttemptGuard 的 UPSERT SQL 保证,不在单测覆盖面内)。
/// </summary>
public class LoginThrottlePolicyTests
{
    private static LoginLockoutOptions Options(
        int max = 5, int windowMinutes = 15, int lockoutMinutes = 15, bool enabled = true) => new()
    {
        Enabled = enabled,
        MaxFailedAttempts = max,
        WindowMinutes = windowMinutes,
        LockoutMinutes = lockoutMinutes,
    };

    private static ThrottleEntryState State(int failures, DateTime windowStart, DateTime? lockedUntil = null) =>
        new() { WindowStart = windowStart, FailureCount = failures, LockedUntil = lockedUntil };

    [Fact]
    public void 无记录时按满额剩余次数放行()
    {
        // Arrange
        var now = DateTime.UtcNow;

        // Act
        var verdict = LoginThrottlePolicy.Check(null, now, Options(max: 5));

        // Assert
        Assert.True(verdict.Allowed);
        Assert.Equal(5, verdict.RemainingAttempts);
    }

    [Fact]
    public void 未达阈值前允许尝试且剩余次数递减()
    {
        // Arrange:窗口内已失败 2 次
        var now = DateTime.UtcNow;
        var state = State(failures: 2, windowStart: now.AddMinutes(-5));

        // Act
        var verdict = LoginThrottlePolicy.Check(state, now, Options(max: 5));

        // Assert:仍放行,剩 3 次
        Assert.True(verdict.Allowed);
        Assert.Equal(3, verdict.RemainingAttempts);
    }

    // 审查 2026-09-08 D-2:开关关闭 = 限流整体旁路(此前零覆盖)
    [Fact]
    public void 开关关闭_即使失败次数超阈值也放行()
    {
        var now = DateTime.UtcNow;
        var state = State(failures: 99, windowStart: now.AddMinutes(-5));

        var verdict = LoginThrottlePolicy.Check(state, now, Options(max: 5, enabled: false));

        Assert.True(verdict.Allowed);
    }

    // 审查 2026-09-08 D-2:阈值为 0 时剩余次数归零;实际"拒绝"由 UPSERT 侧写 LockedUntil 承载,
    // 纯函数仅产剩余额度(边界契约固化,防止未来把拒绝语义误并入本函数)
    [Fact]
    public void 阈值为零_剩余次数归零但本函数不负责拒绝()
    {
        var now = DateTime.UtcNow;
        var state = State(failures: 1, windowStart: now.AddMinutes(-5));

        var verdict = LoginThrottlePolicy.Check(state, now, Options(max: 0));

        Assert.True(verdict.Allowed);
        Assert.Equal(0, verdict.RemainingAttempts);
    }

    [Fact]
    public void 窗口滚过后历史失败清零()
    {
        // Arrange:失败发生在窗口起点之前(>= 窗口起点才算窗口内,与 UPSERT 重置同一口径)
        var now = DateTime.UtcNow;
        var state = State(failures: 4, windowStart: now.AddMinutes(-16));

        // Act
        var verdict = LoginThrottlePolicy.Check(state, now, Options(max: 5, windowMinutes: 15));

        // Assert:计数清零,满额放行
        Assert.True(verdict.Allowed);
        Assert.Equal(5, verdict.RemainingAttempts);
    }

    [Fact]
    public void 窗口起点恰在边界时仍算窗口内()
    {
        // Arrange:window_start 恰等于 now - 窗口(与原内存版 Prune 的 >= 语义一致)
        var now = DateTime.UtcNow;
        var state = State(failures: 4, windowStart: now.AddMinutes(-15));

        // Act
        var verdict = LoginThrottlePolicy.Check(state, now, Options(max: 5, windowMinutes: 15));

        // Assert:剩 1 次,仍放行
        Assert.True(verdict.Allowed);
        Assert.Equal(1, verdict.RemainingAttempts);
    }

    [Fact]
    public void 锁定中拒绝并给出重试等待()
    {
        // Arrange:锁定还剩约 10 分钟
        var now = DateTime.UtcNow;
        var state = State(failures: 5, windowStart: now.AddMinutes(-5), lockedUntil: now.AddMinutes(10));

        // Act
        var verdict = LoginThrottlePolicy.Check(state, now, Options(max: 5, lockoutMinutes: 15));

        // Assert:拒绝且等待时间落在剩余锁定窗口内
        Assert.False(verdict.Allowed);
        Assert.Equal(0, verdict.RemainingAttempts);
        Assert.NotNull(verdict.RetryAfter);
        Assert.InRange(verdict.RetryAfter!.Value.TotalMinutes, 9.9, 10.1);
    }

    [Fact]
    public void 锁定已过期且窗口已滚过则重新满额放行()
    {
        // Arrange
        var now = DateTime.UtcNow;
        var state = State(failures: 5, windowStart: now.AddMinutes(-40), lockedUntil: now.AddMinutes(-1));

        // Act
        var verdict = LoginThrottlePolicy.Check(state, now, Options(max: 5));

        // Assert
        Assert.True(verdict.Allowed);
        Assert.Equal(5, verdict.RemainingAttempts);
    }

    [Fact]
    public void 锁定已过期但窗口内仍有失败则按剩余次数放行()
    {
        // Arrange:锁定时长(1 分钟)短于窗口(15 分钟)的配置下,锁定过期但失败记录仍在窗口内
        var now = DateTime.UtcNow;
        var state = State(failures: 4, windowStart: now.AddMinutes(-5), lockedUntil: now.AddSeconds(-1));

        // Act
        var verdict = LoginThrottlePolicy.Check(state, now, Options(max: 5, windowMinutes: 15, lockoutMinutes: 1));

        // Assert:不重新锁,但剩余次数按窗口内计数递减
        Assert.True(verdict.Allowed);
        Assert.Equal(1, verdict.RemainingAttempts);
    }
}
