using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户公开读接口(P1,方案 §4.2):2026-09-09 起门户整体登录后可见,读接口统一要求门户登录
/// (portal-user 策略,防绕过前端门禁直调 API),IP 限流保留,统计汇总走内存缓存。
/// 安全红线:ContentHtml 以"服务端消毒后的 HTML"出库(安全审查 H-5,2026-09-10 起由读出口的
/// PortalHtmlSanitizer 强制兜底;写入侧在老库导入管道,不因其"应当消毒"而豁免),本端点不回传
/// 任何管理端口径数据——统计汇总只含访客可从公开页面推导的量(D9 拍板)。
/// </summary>
public static class PortalEndpoints
{
    public static IEndpointRouteBuilder MapPortalEndpoints(this IEndpointRouteBuilder app)
    {
        // 合规声明(ICP/公安备案号,2026-11-02 补):门户登录页/页脚在未登录态也要读,
        // 故独立于下面的门户登录闸;两项各自为空时前端不渲染对应链接,无"缺值即报错"语义
        app.MapGet("/api/portal/site-info", (IConfiguration config) =>
                Results.Ok(ApiResponse<SiteInfo>.Ok(new SiteInfo(
                    config["Site:IcpNumber"]?.Trim() ?? "",
                    config["Site:PoliceNumber"]?.Trim() ?? ""))))
            // 显式匿名:登录页/页脚在未登录态读取,同时满足 S1 默认拒绝的授权元数据扫描
            .AllowAnonymous()
            // 全站唯一不限流的匿名 JSON 端点归位(2026-11 评审):公开读档 120 次/分/IP,
            // 与同组栏目/文章同桶,避免匿名端点成为免费刷量面
            .RequireRateLimiting(PortalRateLimiter.PolicyName)
            .ProducesEnvelope<SiteInfo>();

        var group = app.MapGroup("/api/portal")
            .RequireAuthorization(PortalAuth.UserPolicy)
            .RequireRateLimiting(PortalRateLimiter.PolicyName);
        group.MapGet("/categories", CategoriesAsync)
            .ProducesEnvelope<IReadOnlyList<CategoryItem>>();
        group.MapGet("/articles", ArticlesAsync)
            .ProducesEnvelope<PagedResult<ArticleListItem>>();
        group.MapGet("/articles/{id:int}", ArticleAsync)
            .ProducesEnvelope<ArticleDetailItem>();
        group.MapGet("/statistics/summary", SummaryAsync)
            .ProducesEnvelope<IReadOnlyDictionary<string, int>>();
        return app;
    }

    /// <summary>公开站点信息(ICP 备案号与公安备案号):登录页/门户页脚消费,纯配置读。</summary>
    public sealed record SiteInfo(string IcpNumber, string PoliceNumber);

    /// <summary>栏目(顶栏动态菜单与列表页一处来源;只出可见栏目,按排序)。</summary>
    /// <summary>审查 X-8(2026-09-09):补 SortOrder——门户端声明并依赖该字段排序,缺失时 NaN 比较器未定义行为。</summary>
    public sealed record CategoryItem(int Id, string Name, string Slug, int SortOrder);

    /// <summary>文章列表项。</summary>
    public sealed record ArticleListItem(int Id, string Title, string? Summary, string CategorySlug, DateTime PublishedAt);

    /// <summary>文章正文(ContentHtml 为服务端消毒后的 HTML,前端凭契约直接渲染)。</summary>
    public sealed record ArticleDetailItem(int Id, string Title, string CategorySlug, string ContentHtml, string? Source, DateTime PublishedAt);

    private static async Task<IResult> CategoriesAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var items = await db.PortalCategories.AsNoTracking()
            .Where(c => c.Visible)
            .OrderBy(c => c.SortOrder)
            .Select(c => new CategoryItem(c.Id, c.Name, c.Slug, c.SortOrder))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<CategoryItem>>.Ok(items));
    }

    private static async Task<IResult> ArticlesAsync(
        XsBigDataDbContext db, string? category, int page = 1, int pageSize = 15, CancellationToken ct = default)
    {
        // 安全审查 P4:page 上界封顶,消除超大偏移 Skip
        page = Math.Clamp(page, 1, Paging.MaxPortalPage);
        pageSize = Math.Clamp(pageSize, 1, 50);

        var query = db.PortalArticles.AsNoTracking().Where(a => a.Visible);
        if (!string.IsNullOrWhiteSpace(category))
        {
            query = query.Where(a => a.Category != null && a.Category.Slug == category);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(a => a.PublishedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(a => new ArticleListItem(a.Id, a.Title, a.Summary, a.Category!.Slug, a.PublishedAt))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<ArticleListItem>>.Ok(new PagedResult<ArticleListItem>(items, total)));
    }

    private static async Task<IResult> ArticleAsync(
        XsBigDataDbContext db, int id, PortalHtmlSanitizer sanitizer, CancellationToken ct)
    {
        var article = await db.PortalArticles.AsNoTracking()
            .Where(a => a.Visible && a.Id == id)
            .Select(a => new ArticleDetailItem(a.Id, a.Title, a.Category!.Slug, a.ContentHtml, a.Source, a.PublishedAt))
            .FirstOrDefaultAsync(ct);
        if (article is null)
        {
            return Results.Json(ApiResponse<ArticleDetailItem>.Fail("内容不存在或已下线"),
                statusCode: StatusCodes.Status404NotFound);
        }

        // 安全审查 H-5(2026-09-10):读出口强制消毒(纵深防御)。ContentHtml 的写入侧在老库导入管道
        // (不在本仓),不能假设其必然消毒——存储型 XSS 一律在出库前中和,契约语义不变(仍是"消毒后 HTML")
        return Results.Ok(ApiResponse<ArticleDetailItem>.Ok(
            article with { ContentHtml = sanitizer.Sanitize(article.ContentHtml) }));
    }

    /// <summary>D9 统计汇总(2026-09-07 拍板):门户自有表 + 普查公开口径计数,5 分钟内存缓存;
    /// 键集即前端展示子集(未收录键不展示)。设备/告警等管理端口径绝不出现在这里。
    /// 2026-09-09 还原老首页七项统计卡口径,新增 users/experts/supplies/projects/messages;
    /// 全部为公开聚合量,先审后显域(供需)只计公开可见行。
    /// 审查 XS-PERF-04:回源走 CacheEntryLoader——按 key 单飞防冷缓存穿透,工厂自建 scope
    /// 且不捕获请求 ct,请求断开不再产生 disposed/cancelled 噪声。</summary>
    private static async Task<IResult> SummaryAsync(IServiceScopeFactory scopeFactory, IMemoryCache cache)
    {
        var summary = await Infrastructure.CacheEntryLoader.GetOrCreateAsync(
            cache, "portal-statistics", TimeSpan.FromMinutes(5),
            async (scopes, ct) =>
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
                var articles = await db.PortalArticles.AsNoTracking().CountAsync(a => a.Visible, ct);
                var policies = await db.PortalArticles.AsNoTracking()
                    .CountAsync(a => a.Visible && a.Category != null && a.Category.Slug == "policy", ct);
                var entities = await db.CensusEntities.AsNoTracking().CountAsync(e => e.State, ct);
                var users = await db.PortalUsers.AsNoTracking().CountAsync(ct);
                var experts = await db.PortalUsers.AsNoTracking()
                    .CountAsync(u => u.Level == PortalUserLevel.Expert, ct);
                var supplies = await db.PortalSupplyDemands.AsNoTracking()
                    .CountAsync(s => s.Status == PortalSupplyStatus.Published, ct);
                var projects = await db.PortalProjectPublicities.AsNoTracking().CountAsync(ct);
                var messages = await db.PortalMessages.AsNoTracking().CountAsync(ct);
                return new Dictionary<string, int>
                {
                    ["users"] = users,
                    ["policies"] = policies,
                    ["projects"] = projects,
                    ["supplies"] = supplies,
                    ["articles"] = articles,
                    ["experts"] = experts,
                    ["messages"] = messages,
                    ["entities"] = entities,
                };
            },
            scopeFactory);
        return Results.Ok(ApiResponse<IReadOnlyDictionary<string, int>>.Ok(summary));
    }
}
