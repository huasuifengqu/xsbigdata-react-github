namespace XsBigData.Api.Infrastructure.Partitioning;

/// <summary>
/// 分区维护配置，节名为 Partitioning。纳管表使用 RANGE 月分区，分区名为「表名_YYYY_MM」。
/// </summary>
public sealed class PartitioningOptions
{
    public const string SectionName = "Partitioning";

/// <summary>控制非生产宿主巡检及生产预建、归档。关闭后，生产维护命令仍补齐当月并处理已入队请求。</summary>
    public bool Enabled { get; set; } = true;

/// <summary>非生产宿主的巡检间隔，单位为分钟。生产任务的执行频率由外部调度器配置。</summary>
    public int CheckIntervalMinutes { get; set; } = 60;

/// <summary>当月之外再预建的月份数。设为 0 时只保证当月分区。</summary>
    public int CreateAheadMonths { get; set; } = 3;

/// <summary>纳管分区表清单，也作为 ETL 补建请求的表名白名单。</summary>
    public List<PartitionTableOptions> Tables { get; set; } =
    [
        new("sensor_readings", 12),
        new("alert_events", 24),
    ];
}

/// <param name="TableName">分区父表名(snake_case;DDL 标识符无法参数化,须符合 ^[a-z_][a-z0-9_]*$ 白名单)。</param>
/// <param name="RetainMonths">当月之外保留的历史月数。分区上界不晚于「当月起点减去保留月数」时可归档。0 只保留当月及预建分区，-1 禁止归档。</param>
public sealed record PartitionTableOptions(string TableName, int RetainMonths);
