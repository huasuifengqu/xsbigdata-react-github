namespace XsBigData.Api.Features.Statistics;

/// <summary>
/// 大屏统计端点的响应契约。
/// 这些载荷此前以匿名 <c>object</c> 声明,OpenAPI 里没有 schema,前端只能手写镜像类型;
/// 集中成具名 record 后,契约生成器可产出类型别名与运行期守卫,前后端形状不再靠人记。
/// 字段名保持业务语义(序列化为 camelCase),与既有前端消费口径一一对应。
/// 命名带 Statistics 前缀:OpenAPI 的 schema 名只取简单类型名,跨域同名会被静默合并。
/// </summary>
public sealed record StatisticsIndustryAreaRow(string Industry, long Area);

public sealed record StatisticsAreaRegion(int GeographyId, string Name);

/// <summary>产业年报实绩或年度预测，单位来自相应源表。</summary>
public sealed record StatisticsYieldRow(int Year, long Yield, string Unit);

/// <summary>产值排行。</summary>
public sealed record StatisticsOutputRankingRow(string Industry, long OutputValue, int? Year);

/// <summary>经营土地占比(按镇)。</summary>
public sealed record StatisticsLandProportionRow(string Town, long Area);

/// <summary>经营主体计数(按主体类型)。</summary>
public sealed record StatisticsEntityCountRow(string EntityType, int Count);

/// <summary>经营主体计数(按产业)。</summary>
public sealed record StatisticsIndustryCountRow(string Industry, int Count);

/// <summary>经营主体分布(镇域 × 产业)。</summary>
public sealed record StatisticsGeographyIndustryCountRow(
    int GeographyId, string Name, string Industry, int Count);

/// <summary>经营主体分布两段结果集。</summary>
public sealed record StatisticsEntitiesDistribution(
    IReadOnlyList<StatisticsIndustryCountRow> ByIndustry,
    IReadOnlyList<StatisticsGeographyIndustryCountRow> ByGeography);

/// <summary>历年产值趋势。</summary>
public sealed record StatisticsAnnualTrendRow(int Year, long OutputValue, long Yield);

/// <summary>最新年度各产业三数。</summary>
public sealed record StatisticsLatestYearItemRow(
    string Industry, long Area, long Yield, long OutputValue);

/// <summary>最新年度汇总(无数据时 year 为 null、items 为空数组)。</summary>
public sealed record StatisticsLatestYear(
    int? Year, IReadOnlyList<StatisticsLatestYearItemRow> Items);

/// <summary>大屏首页聚合。</summary>
public sealed record StatisticsScreenOverview(
    IReadOnlyList<StatisticsLandProportionRow> LandProportions,
    IReadOnlyList<StatisticsIndustryAreaRow> IndustryAreas,
    IReadOnlyList<StatisticsAreaRegion> AreaRegions,
    IReadOnlyList<StatisticsOutputRankingRow> OutputRankings,
    StatisticsEntitiesDistribution EntitiesDistribution,
    IReadOnlyList<StatisticsEntityCountRow> EntitiesStats);
