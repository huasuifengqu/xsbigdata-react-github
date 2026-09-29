namespace XsBigData.Api.Infrastructure;

/// <summary>DISTINCT ON 物化载体(含上报时间;列别名对齐属性名,EF SqlQuery 按属性名绑定列)。
/// 审查 N-26(2026-09-09):同一形状此前在 DeviceScreen/IndustryScreen/AlertEvaluation
/// 各自 private 定义,共 4 份;收敛为共享投影。</summary>
public sealed class LatestReading
{
    public int SensorId { get; init; }

    public double Value { get; init; }

    public DateTime RecordedAt { get; init; }
}

/// <summary>仅值版(IndustryScreen 统计处不取时间列)。</summary>
public sealed class LatestValueReading
{
    public int SensorId { get; init; }

    public double Value { get; init; }
}
