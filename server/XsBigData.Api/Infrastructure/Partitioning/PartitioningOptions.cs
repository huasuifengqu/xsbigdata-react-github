namespace XsBigData.Api.Infrastructure.Partitioning;

/// <summary>
/// 分区维护配置(节名 Partitioning)。缺省内建两张分区表,配置文件可整体覆盖;
/// 巡检逻辑只依赖「表名_YYYY_MM 月分区命名规约 + RANGE 月粒度」这一条约定(初始迁移均已遵守)。
/// </summary>
public sealed class PartitioningOptions
{
    public const string SectionName = "Partitioning";

    /// <summary>总开关(false 时不启动维护巡检)。</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>巡检间隔(分钟)。巡检是幂等状态比对而非按日期触发,停机跨月由下一轮自动补齐。</summary>
    public int CheckIntervalMinutes { get; set; } = 60;

    /// <summary>预建提前量:保证从当月起未来 N 个月的分区存在。</summary>
    public int CreateAheadMonths { get; set; } = 3;

    /// <summary>纳管分区表清单(配置覆盖时须写出全部表)。</summary>
    public List<PartitionTableOptions> Tables { get; set; } =
    [
        new("sensor_readings", 12),
        new("alert_events", 24),
    ];
}

/// <param name="TableName">分区父表名(snake_case;DDL 标识符无法参数化,须符合 ^[a-z_][a-z0-9_]*$ 白名单)。</param>
/// <param name="RetainMonths">保留月数(含当月):上界早于「当月起点-RetainMonths」的分区被 DETACH 归档;0 = 只保留当月;负数 = 不归档。</param>
public sealed record PartitionTableOptions(string TableName, int RetainMonths);
