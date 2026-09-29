using Xunit;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Partitioning;

namespace XsBigData.Api.Tests;

/// <summary>
/// 分区月边界判定(技术债清单 3.5/A-16 剩余验收):注入固定时钟,
/// 确定性验证"当月 ~ 当月+CreateAheadMonths"的期望分区集合在跨月瞬间切换——
/// 此前时间取自宿主本地时间(TZ=UTC 容器下整体偏 8 小时),月边界与数据写入错开。
/// </summary>
public sealed class PartitionMonthBoundaryTests
{
    /// <summary>固定时钟测试替身:UTC 时刻可任意指定,配合 BeijingTimeProvider 换算北京墙钟。</summary>
    private sealed class FixedTimeProvider(DateTimeOffset utcNow) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => utcNow;
    }

    [Fact]
    public void BeijingNow_WithFixedUtcClock_ReturnsBeijingWallTime()
    {
        // UTC 2026-09-30 16:30 = 北京 2026-10-01 00:30(跨月瞬间)
        var provider = new FixedTimeProvider(new DateTimeOffset(2026, 9, 30, 16, 30, 0, TimeSpan.Zero));
        var now = BeijingTimeProvider.BeijingNow(provider);
        Assert.Equal(new DateTime(2026, 10, 1, 0, 30, 0), now);
    }

    [Fact]
    public void ExpectedMonths_MonthBeforeBoundary_EndsWithCurrentMonth()
    {
        // 北京 2026-09-30 23:59:当月仍为 9 月
        var provider = new FixedTimeProvider(new DateTimeOffset(2026, 9, 30, 15, 59, 0, TimeSpan.Zero));
        var months = PartitionMaintenanceService.ExpectedMonths(BeijingTimeProvider.BeijingNow(provider), createAheadMonths: 3);
        Assert.Equal(
            [new DateTime(2026, 9, 1), new DateTime(2026, 10, 1), new DateTime(2026, 11, 1), new DateTime(2026, 12, 1)],
            months);
    }

    [Fact]
    public void ExpectedMonths_MonthAfterBoundary_StartsAtNextMonth()
    {
        // 北京 2026-10-01 00:01:当月已切 10 月,期望集合整体前移(9 月分区不再预建、进入归档判定)
        var provider = new FixedTimeProvider(new DateTimeOffset(2026, 10, 1, 0, 1, 0, TimeSpan.Zero));
        var months = PartitionMaintenanceService.ExpectedMonths(BeijingTimeProvider.BeijingNow(provider), createAheadMonths: 3);
        Assert.Equal(
            [new DateTime(2026, 10, 1), new DateTime(2026, 11, 1), new DateTime(2026, 12, 1), new DateTime(2027, 1, 1)],
            months);
    }

    [Fact]
    public void BeijingClock_ProviderInjection_FlowsThroughStaticNow()
    {
        // BeijingClock 静态口径与注入式 TimeProvider 同源:注入固定时钟后 Now 跟随
        var original = new FixedTimeProvider(new DateTimeOffset(2026, 9, 15, 4, 0, 0, TimeSpan.Zero));
        try
        {
            BeijingClock.SetProvider(original);
            Assert.Equal(new DateTime(2026, 9, 15, 12, 0, 0), BeijingClock.Now);
        }
        finally
        {
            BeijingClock.SetProvider(BeijingTimeProvider.Instance);
        }
    }
}
