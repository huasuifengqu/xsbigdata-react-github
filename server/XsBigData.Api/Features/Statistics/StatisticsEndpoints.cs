using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Statistics;

/// <summary>
/// 大屏统计接口。普查读 census_*，产业年报和预测分别只读对应的全量镜像。
/// 数据为公开普查汇总,组级要求 screen:view 权限(审查 W-2:原仅要求登录,现以权限码区分大屏账号)。
/// 口径出处:old/老库提取/kyzhty_new_ddl.sql 的 BI_*_ZZW 定义体。
/// </summary>
/// <remarks>
/// 各口径的查询内核集中在"查询内核"区,单端点与首页聚合端点共用,口径只此一处,不会两套漂移。
///
/// /screen-overview 聚合端点存在的原因:大屏首页原本在 onMounted 里并发拉 5 个统计端点,
/// 而浏览器对同一 origin 的 HTTP/1.1 连接上限是 6,页面首载时这些请求要与 echarts /
/// element-plus 等大块静态资源争抢连接(开发态还要叠加大屏并不需要的 DevTools sourcemap 下载),
/// 冷启动时表现为个别请求排队到 2 秒上下。聚合为一个请求后争抢面缩小 80%,
/// 并省去 4 次往返、4 次鉴权与 4 次 DbContext 创建。
///
/// 审查修复 2026-10-07 P-2:全端点套 5 分钟 CacheEntryLoader 缓存(普查数据近乎静态,
/// 与产业大屏 VarietyOccupation 同口径)。普查汇总全域共享、不随用户数据范围变化
/// (端点不触 DataScopeContext),缓存键只含业务参数(镇域/产业码)即可安全共享;
/// 回源经 CacheEntryLoader 单飞 + 自建 scope 解析 DbContext,不捕获请求作用域对象。
/// </remarks>
public static class StatisticsEndpoints
{
    // A-P2-13:产业字典已迁 system_settings(键 statistics.industry_names),
    // 解析/缓存/数字码 ↔ 中文翻译统一在 IndustryDictionary,本文件只按需取字典再翻译。

    /// <summary>普查统计缓存键前缀(审查修复 2026-10-07 P-2)。</summary>
    private const string CacheKeyPrefix = "statistics:";

    /// <summary>普查汇总缓存 TTL(审查修复 2026-10-07 P-2,与产业大屏缓存口径一致)。</summary>
    private static readonly TimeSpan CacheTtl = TimeSpan.FromMinutes(5);

    public static IEndpointRouteBuilder MapStatisticsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/statistics").WithTags("大屏统计")
            .RequireAuthorization(AppPermissions.ScreenView);

        group.MapGet("/industry-areas", IndustryAreasAsync)
            .ProducesEnvelope<IReadOnlyList<StatisticsIndustryAreaRow>>();
        group.MapGet("/output-rankings", OutputRankingsAsync)
            .ProducesEnvelope<IReadOnlyList<StatisticsOutputRankingRow>>();
        group.MapGet("/land-proportions", LandProportionsAsync)
            .ProducesEnvelope<IReadOnlyList<StatisticsLandProportionRow>>();
        group.MapGet("/entities-distribution", EntitiesDistributionAsync)
            .ProducesEnvelope<StatisticsEntitiesDistribution>();
        group.MapGet("/entities-stats", EntitiesStatsAsync)
            .ProducesEnvelope<IReadOnlyList<StatisticsEntityCountRow>>();
        group.MapGet("/annual-trends", AnnualTrendsAsync)
            .ProducesEnvelope<IReadOnlyList<StatisticsAnnualTrendRow>>();
        group.MapGet("/industry-yields", IndustryYieldsAsync)
            .ProducesEnvelope<IReadOnlyList<StatisticsYieldRow>>();
        group.MapGet("/latest-year", LatestYearAsync)
            .ProducesEnvelope<StatisticsLatestYear>();
        // 首页聚合:一次取全,替代上面前五个端点的并发拉取(理由见类注释)
        group.MapGet("/screen-overview", ScreenOverviewAsync)
            .ProducesEnvelope<StatisticsScreenOverview>();

        return app;
    }

    // ---------- 查询内核:单端点与聚合端点共用 ----------

    // 旧版按地域排序并默认选择第一项。区级已经包含镇级，不能再求和。
    private static async Task<List<StatisticsAreaRegion>> QueryAreaRegionsAsync(
        XsBigDataDbContext db, CancellationToken ct) =>
        await db.CensusGeographies.AsNoTracking()
            .Where(g => g.State && db.CensusIndustrialAreas.Any(a => a.State && a.GeographyId == g.Id))
            .OrderBy(g => g.SortOrder).ThenBy(g => g.LegacyId).ThenBy(g => g.Id)
            .Select(g => new StatisticsAreaRegion(g.Id, g.Name)).ToListAsync(ct);

    /// <summary>单一地域的产业面积。未维护地域时只统计未分区记录。</summary>
    private static async Task<IReadOnlyList<StatisticsIndustryAreaRow>> QueryIndustryAreasAsync(
        XsBigDataDbContext db, int? geographyId, CancellationToken ct)
    {
        var query = db.CensusIndustrialAreas.AsNoTracking().Where(a => a.State && a.GeographyId == geographyId);

        var rows = await query
            .GroupBy(a => a.Industry)
            .Select(g => new { Industry = g.Key, Area = g.Sum(x => x.Area) })
            .OrderByDescending(x => x.Area)
            .ToListAsync(ct);
        return rows.Select(x => new StatisticsIndustryAreaRow(x.Industry, x.Area)).ToList();
    }

    /// <summary>产值排行(倒序)。</summary>
    private static async Task<IReadOnlyList<StatisticsOutputRankingRow>> QueryOutputRankingsAsync(
        XsBigDataDbContext db, CancellationToken ct)
    {
        var rows = await db.CensusOutputRankings.AsNoTracking().Where(r => r.State)
            .OrderByDescending(r => r.OutputValue)
            .Select(r => new { r.Industry, r.OutputValue, r.Memo })
            .ToListAsync(ct);
        // 旧版用备注保存统计年份。没有明确年份时不以当前年份代替。
        return rows.Select(x => new StatisticsOutputRankingRow(x.Industry, x.OutputValue,
            int.TryParse(x.Memo?.Trim().TrimEnd('年'), out var year) && year is >= 1000 and <= 9999 ? year : null)).ToList();
    }

    /// <summary>经营土地占比(按镇,面积倒序)。</summary>
    private static async Task<IReadOnlyList<StatisticsLandProportionRow>> QueryLandProportionsAsync(
        XsBigDataDbContext db, CancellationToken ct)
    {
        var rows = await db.CensusLandProportions.AsNoTracking().Where(l => l.State)
            .OrderByDescending(l => l.Area)
            .Select(l => new { Town = l.TownName, l.Area })
            .ToListAsync(ct);
        return rows.Select(x => new StatisticsLandProportionRow(x.Town, x.Area)).ToList();
    }

    /// <summary>按 BI_jingyingzhuti_ZZW 的主体名称、地区、产业、类型去重。同主体多条产品明细只计一次。</summary>
    private static async Task<IReadOnlyList<StatisticsEntityCountRow>> QueryEntitiesStatsAsync(
        XsBigDataDbContext db, CancellationToken ct)
    {
        var rows = await db.CensusEntities.AsNoTracking().Where(e => e.State && e.EntityType != null)
            .Select(e => new { e.Name, e.GeographyId, e.Industry, e.EntityType })
            .Distinct()
            .GroupBy(e => e.EntityType)
            .Select(g => new { EntityType = g.Key!, Count = g.Count() })
            .OrderBy(x => x.EntityType)
            .ToListAsync(ct);
        return rows.Select(x => new StatisticsEntityCountRow(x.EntityType, x.Count)).ToList();
    }

    /// <summary>经营主体分布两段结果集:按产业计数 + 按镇域×产业计数(产业码经字典翻译中文名)。</summary>
    private static async Task<StatisticsEntitiesDistribution> QueryEntitiesDistributionAsync(
        XsBigDataDbContext db, string[] names, CancellationToken ct)
    {
        var byIndustry = await db.CensusEntities.AsNoTracking().Where(e => e.State && e.Industry != null)
            .GroupBy(e => e.Industry)
            .Select(g => new { Industry = g.Key!, Count = g.Count() })
            .ToListAsync(ct);

        var byGeography = await db.CensusEntities.AsNoTracking()
            .Where(e => e.State && e.GeographyId != null && e.Industry != null)
            .GroupBy(e => new { e.GeographyId, Name = e.Geography!.Name, e.Industry })
            .Select(g => new { g.Key.GeographyId, g.Key.Name, Industry = g.Key.Industry, Count = g.Count() })
            .ToListAsync(ct);

        return new StatisticsEntitiesDistribution(
            byIndustry
                .Select(x => new StatisticsIndustryCountRow(IndustryDictionary.ToName(names, x.Industry), x.Count))
                .OrderByDescending(x => x.Count)
                .ToList(),
            byGeography
                .Select(x => new StatisticsGeographyIndustryCountRow(
                    x.GeographyId!.Value,
                    x.Name,
                    IndustryDictionary.ToName(names, x.Industry!),
                    x.Count))
                .OrderBy(x => x.GeographyId)
                .ToList());
    }

    /// <summary>分地域年度普查汇总，可按产业过滤。产业年报另见 industry-yields。</summary>
    private static async Task<IReadOnlyList<StatisticsAnnualTrendRow>> QueryAnnualTrendsAsync(
        XsBigDataDbContext db, string[] names, string? industry, CancellationToken ct)
    {
        var query = db.CensusAnnualStats.AsNoTracking().Where(a => a.State);
        var code = IndustryDictionary.ToCode(names, industry);
        if (!string.IsNullOrWhiteSpace(code))
        {
            query = query.Where(a => a.Industry == code);
        }

        var rows = await query
            .GroupBy(a => a.Year)
            .Select(g => new { Year = g.Key, OutputValue = g.Sum(x => x.OutputValue), Yield = g.Sum(x => x.Yield) })
            .OrderBy(x => x.Year)
            .ToListAsync(ct);
        return rows.Select(x => new StatisticsAnnualTrendRow(x.Year, x.OutputValue, x.Yield)).ToList();
    }

    /// <summary>分地域普查表最新年度的面积、产量、产值。</summary>
    private static async Task<StatisticsLatestYear> QueryLatestYearAsync(
        XsBigDataDbContext db, string[] names, CancellationToken ct)
    {
        var latest = await db.CensusAnnualStats.AsNoTracking().Where(a => a.State)
            .MaxAsync(a => (int?)a.Year, ct);
        if (latest is null)
        {
            return new StatisticsLatestYear(null, []);
        }

        var rawItems = await db.CensusAnnualStats.AsNoTracking()
            .Where(a => a.State && a.Year == latest)
            .GroupBy(a => a.Industry)
            .Select(g => new { g.Key, Area = g.Sum(x => x.Area), Yield = g.Sum(x => x.Yield), OutputValue = g.Sum(x => x.OutputValue) })
            .ToListAsync(ct);
        var items = rawItems
            .Select(x => new StatisticsLatestYearItemRow(
                IndustryDictionary.ToName(names, x.Key), x.Area, x.Yield, x.OutputValue))
            .OrderBy(x => x.Industry)
            .ToList();
        return new StatisticsLatestYear(latest, items);
    }

    // ---------- 单端点 ----------

    /// <summary>产业面积(原 BI_chanyemianji_ZZW:census_industrial_areas 按产业汇总,面积倒序;可按镇域过滤)。</summary>
    private static async Task<IResult> IndustryAreasAsync(
        IMemoryCache cache, IServiceScopeFactory scopeFactory, int? geographyId = null)
    {
        // 不带地域的工作台与大屏默认选择相同。
        var cacheKey = $"{CacheKeyPrefix}industry-areas:{(geographyId is { } gid ? gid.ToString(CultureInfo.InvariantCulture) : "*")}";
        var data = await CacheEntryLoader.GetOrCreateAsync(cache, cacheKey, CacheTtl, async (sf, token) =>
        {
            using var scope = sf.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            var selected = geographyId ?? (await QueryAreaRegionsAsync(db, token)).FirstOrDefault()?.GeographyId;
            return await QueryIndustryAreasAsync(db, selected, token);
        }, scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyList<StatisticsIndustryAreaRow>>.Ok(data));
    }

    /// <summary>产值排行(原 BI_chanyechanzhi_ZZW:census_output_rankings 产值倒序)。</summary>
    private static async Task<IResult> OutputRankingsAsync(IMemoryCache cache, IServiceScopeFactory scopeFactory)
    {
        var data = await CacheEntryLoader.GetOrCreateAsync(cache, $"{CacheKeyPrefix}output-rankings", CacheTtl, async (sf, token) =>
        {
            using var scope = sf.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            return await QueryOutputRankingsAsync(db, token);
        }, scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyList<StatisticsOutputRankingRow>>.Ok(data));
    }

    /// <summary>经营土地占比(原 BI_jingyingtudizhanbi_ZZW:census_land_proportions 面积倒序)。</summary>
    private static async Task<IResult> LandProportionsAsync(IMemoryCache cache, IServiceScopeFactory scopeFactory)
    {
        var data = await CacheEntryLoader.GetOrCreateAsync(cache, $"{CacheKeyPrefix}land-proportions", CacheTtl, async (sf, token) =>
        {
            using var scope = sf.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            return await QueryLandProportionsAsync(db, token);
        }, scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyList<StatisticsLandProportionRow>>.Ok(data));
    }

    /// <summary>
    /// 经营主体六卡计数(老版右栏统计卡):entity_type 字典码 COMPANY1~7 直接计数。
    /// 口径对账(2026-09-01 与老版大屏实拍数字吻合):COMPANY1=高新企业/COMPANY2=龙头企业/
    /// COMPANY3=家庭农场/COMPANY4=农业合作社/COMPANY6=有机认证;COMPANY5(绿色食品)与
    /// COMPANY7 口径待按图收口,前端暂不展示这两码的精确语义。
    /// </summary>
    private static async Task<IResult> EntitiesStatsAsync(IMemoryCache cache, IServiceScopeFactory scopeFactory)
    {
        var data = await CacheEntryLoader.GetOrCreateAsync(cache, $"{CacheKeyPrefix}entities-stats", CacheTtl, async (sf, token) =>
        {
            using var scope = sf.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            return await QueryEntitiesStatsAsync(db, token);
        }, scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyList<StatisticsEntityCountRow>>.Ok(data));
    }

    /// <summary>经营主体分布(原 BI_jingyingzhuti_ZZW 的两段结果集:按产业计数 + 按镇域×产业计数)。</summary>
    private static async Task<IResult> EntitiesDistributionAsync(IMemoryCache cache, IServiceScopeFactory scopeFactory)
    {
        var data = await CacheEntryLoader.GetOrCreateAsync(cache, $"{CacheKeyPrefix}entities-distribution", CacheTtl, async (sf, token) =>
        {
            using var scope = sf.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            return await QueryEntitiesDistributionAsync(db, await IndustryDictionary.GetNamesAsync(cache, sf), token);
        }, scopeFactory);
        return Results.Ok(ApiResponse<StatisticsEntitiesDistribution>.Ok(data));
    }

    /// <summary>分地域年度普查汇总，可按产业过滤。产业年报另见 industry-yields。</summary>
    private static async Task<IResult> AnnualTrendsAsync(
        IMemoryCache cache, IServiceScopeFactory scopeFactory, string? industry = null)
    {
        // 键用字典反查后的产业码归一:中文名/数字码/未知名共键,键基数收敛在字典规模内,防任意串撑大键空间
        var code = IndustryDictionary.ToCode(await IndustryDictionary.GetNamesAsync(cache, scopeFactory), industry);
        var cacheKey = $"{CacheKeyPrefix}annual-trends:{(string.IsNullOrWhiteSpace(code) ? "*" : code)}";
        var data = await CacheEntryLoader.GetOrCreateAsync(cache, cacheKey, CacheTtl, async (sf, token) =>
        {
            using var scope = sf.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            return await QueryAnnualTrendsAsync(db, await IndustryDictionary.GetNamesAsync(cache, sf), industry, token);
        }, scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyList<StatisticsAnnualTrendRow>>.Ok(data));
    }

    /// <summary>分地域普查表最新年度的面积、产量、产值。</summary>
    private static async Task<IResult> LatestYearAsync(IMemoryCache cache, IServiceScopeFactory scopeFactory)
    {
        var data = await CacheEntryLoader.GetOrCreateAsync(cache, $"{CacheKeyPrefix}latest-year", CacheTtl, async (sf, token) =>
        {
            using var scope = sf.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            return await QueryLatestYearAsync(db, await IndustryDictionary.GetNamesAsync(cache, sf), token);
        }, scopeFactory);
        return Results.Ok(ApiResponse<StatisticsLatestYear>.Ok(data));
    }

    // BI_chanyechanliang_ZZW 与 BI_chanliangyuce_ZZW 分别取产业年报和年度预测。
    // 不能用分地域普查表填空，也不能跨单位累加。
    private static async Task<IResult> IndustryYieldsAsync(
        IMemoryCache cache, IServiceScopeFactory scopeFactory, string industry, bool forecast = false)
    {
        var names = await IndustryDictionary.GetNamesAsync(cache, scopeFactory);
        if (!int.TryParse(IndustryDictionary.ToCode(names, industry), out var id) || id < 1 || id >= names.Length)
        {
            return Results.Ok(ApiResponse<IReadOnlyList<StatisticsYieldRow>>.Ok([]));
        }

        var data = await CacheEntryLoader.GetOrCreateAsync(cache, $"{CacheKeyPrefix}industry-yields:{id}:{forecast}",
            CacheTtl, async (sf, token) =>
            {
                using var scope = sf.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
                var table = forecast ? "legacy_mirror.yf_production_budget_tbl" : "legacy_mirror.yf_propertyinfo_tbl";
                if (!await db.Database.SqlQuery<bool>($"SELECT to_regclass({table}) IS NOT NULL AS \"Value\"").SingleAsync(token))
                {
                    return new List<StatisticsYieldRow>();
                }

                FormattableString sql = forecast
                    ? (FormattableString)$"""
                        SELECT cycle AS year, sum(totalnum)::bigint AS yield, coalesce(nullif(trim(unit), ''), '公斤') AS unit
                        FROM legacy_mirror.yf_production_budget_tbl
                        WHERE state = 1 AND cycletype = 3 AND plantitem_id = {id}
                          AND cycle BETWEEN 1000 AND 9999 AND totalnum IS NOT NULL
                        GROUP BY 1, 3 ORDER BY 1, 3
                        """
                    : $"""
                        SELECT year::int AS year, sum(yield)::bigint AS yield, coalesce(nullif(trim(memo), ''), '吨') AS unit
                        FROM legacy_mirror.yf_propertyinfo_tbl
                        WHERE state = 1 AND propertyclass = {id.ToString(CultureInfo.InvariantCulture)}
                          AND year ~ '^[0-9][0-9][0-9][0-9]$' AND yield IS NOT NULL
                        GROUP BY 1, 3 ORDER BY 1, 3
                        """;
                return await db.Database.SqlQuery<StatisticsYieldRow>(sql).ToListAsync(token);
            }, scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyList<StatisticsYieldRow>>.Ok(data));
    }

    // ---------- 首页聚合 ----------

    /// <summary>
    /// 大屏首页一次性取全部统计口径:土地占比 / 产业面积 / 产值排行 / 主体分布 / 主体六卡。
    /// 整包 5 分钟缓存(审查修复 2026-10-07 P-2):轮询请求只打缓存;冷缓存回源串行执行各口径
    /// (DbContext 非线程安全,不能在同一上下文上并行执行查询;各查询均为千行级且命中索引,
    /// 串行总耗时仍在毫秒级),且回源经 CacheEntryLoader 单飞,冷缓存并发不穿透。
    /// </summary>
    private static async Task<IResult> ScreenOverviewAsync(IMemoryCache cache, IServiceScopeFactory scopeFactory)
    {
        var data = await CacheEntryLoader.GetOrCreateAsync(cache, $"{CacheKeyPrefix}screen-overview", CacheTtl, async (sf, token) =>
        {
            using var scope = sf.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            var names = await IndustryDictionary.GetNamesAsync(cache, sf);
            var regions = await QueryAreaRegionsAsync(db, token);
            return new StatisticsScreenOverview(
                await QueryLandProportionsAsync(db, token),
                await QueryIndustryAreasAsync(db, regions.FirstOrDefault()?.GeographyId, token),
                regions,
                await QueryOutputRankingsAsync(db, token),
                await QueryEntitiesDistributionAsync(db, names, token),
                await QueryEntitiesStatsAsync(db, token));
        }, scopeFactory);
        return Results.Ok(ApiResponse<StatisticsScreenOverview>.Ok(data));
    }
}
