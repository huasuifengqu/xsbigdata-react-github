namespace XsBigData.Api.Domain.Device;

/// <summary>
/// 传感器读数流水(新表,老系统读数仅在内存/大屏使用)。
/// 数据量大,按 RecordedAt 做 PG 原生 RANGE 月分区:EF 不支持声明式分区映射,
/// 分区 DDL 在迁移中手写(参考库 DotNet10/EFCore10-Npgsql.md §4);
/// 分区键必须包含在主键中(PG 硬性规则),故为 (Id, RecordedAt) 复合主键。
/// </summary>
public class SensorReading
{
    public long Id { get; set; }

    public int SensorId { get; set; }

    /// <summary>采集时间(分区键,北京时间本地时间语义)。</summary>
    public DateTime RecordedAt { get; set; }

    /// <summary>读数值(采集侧已完成型号公式换算与校正系数处理的业务值)。</summary>
    public double Value { get; set; }

    public Sensor? Sensor { get; set; }
}
