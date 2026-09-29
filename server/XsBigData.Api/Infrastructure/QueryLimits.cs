namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 查询口径常量集中处(A-P2-8):此前 MaxQueryDays=31 在告警/流水/大屏三个端点文件各写一份、
/// 治理端点直接写字面量,页面大小默认值 10/20/50/100 散落各端点。统一引用本类,避免口径漂移。
/// </summary>
public static class QueryLimits
{
    /// <summary>单次时间范围查询最长跨度(天):防跨分区大范围扫描(告警/流水/大屏/治理共用)。</summary>
    public const int MaxQueryDays = 31;

    /// <summary>默认页大小:台账/设备类列表(用户、摄像头、传感器、地块、基地等)。</summary>
    public const int PageSizeSmall = 10;

    /// <summary>默认页大小:告警/审计/普查/治理等中等列表。</summary>
    public const int PageSizeMedium = 20;

    /// <summary>默认页大小:产业面积等较宽列表。</summary>
    public const int PageSizeMediumLarge = 50;

    /// <summary>默认页大小:传感器流水(读数密度高,页取更大)。</summary>
    public const int PageSizeLarge = 100;
}
