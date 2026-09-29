namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 业务时钟(审查 2026-09-08 A-16):全库 DateTime 列均为 timestamp without time zone,
/// 语义 = 北京时间墙钟。此前散落各处的宿主本地时间取值——容器化(TZ=UTC)后
/// 所有业务时间戳整体偏 8 小时,且分区月边界与数据写入错开(报告 A-16/B-6 同源问题)。
/// 统一经此入口取北京时间:由 UTC 显式换算,与宿主时区解耦;返回 Kind=Unspecified,
/// 直写 timestamp without time zone 列(Npgsql 对 Unspecified 不做时区转换)。
/// 技术债清单 3.5(A-16 剩余):时间源收敛到 TimeProvider 抽象——静态入口保持不变,
/// 时区解析与注入式取时统一在 <see cref="BeijingTimeProvider"/>;
/// DI 侧注册 BeijingTimeProvider.Instance 供构造注入,测试可注入固定时钟。
/// </summary>
public static class BeijingClock
{
    /// <summary>时间源(生产恒为 System;仅测试经 <see cref="SetProvider"/> 注入固定时钟)。</summary>
    private static TimeProvider provider = BeijingTimeProvider.Instance;

    /// <summary>当前北京时间墙钟(Kind=Unspecified)。UtcDateTime 走 DateTime 重载,换算结果 Kind=Unspecified。</summary>
    public static DateTime Now => BeijingTimeProvider.BeijingNow(provider);

    /// <summary>当前北京时间日期(墙钟当天 00:00)。分区边界/对账等"今天"口径统一入口
    /// (审查 N-9:宿主 DateTime.Today 在 TZ=UTC 容器下会整体偏 8 小时,算错分区月份)。</summary>
    public static DateTime Today => Now.Date;

    /// <summary>测试注入固定时钟(进程级单点,测试内用 try/finally 复原;生产代码不得调用)。</summary>
    internal static void SetProvider(TimeProvider value) =>
        provider = value ?? throw new ArgumentNullException(nameof(value));
}
