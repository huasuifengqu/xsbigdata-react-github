using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Census;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Census;

/// <summary>
/// 统计数字族 CRUD:年度统计/产业面积/品种普查/土地占比/产值排行。
/// 五表同构(数字维度表),权限统一挂 censusSurvey 组;校验只做存在性与地理域/品种引用。
/// </summary>
public static class CensusSurveyEndpoints
{
    public static IEndpointRouteBuilder MapCensusSurveyEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/census").WithTags("普查-统计数字");
        group.MapGet("/annual-stats", ListAnnualAsync).RequirePermission(AppPermissions.CensusSurveyList)
            .ProducesEnvelope<PagedResult<AnnualStatRow>>();
        group.MapPost("/annual-stats", SaveAnnualAsync).RequirePermission(AppPermissions.CensusSurveyAdd)
            .ProducesEnvelope();
        group.MapDelete("/annual-stats/{id:int}", DeleteAnnualAsync).RequirePermission(AppPermissions.CensusSurveyDelete)
            .ProducesEnvelope();
        group.MapGet("/industrial-areas", ListIndustrialAsync).RequirePermission(AppPermissions.CensusSurveyList)
            .ProducesEnvelope<PagedResult<IndustrialAreaRow>>();
        group.MapPost("/industrial-areas", SaveIndustrialAsync).RequirePermission(AppPermissions.CensusSurveyAdd)
            .ProducesEnvelope();
        group.MapDelete("/industrial-areas/{id:int}", DeleteIndustrialAsync).RequirePermission(AppPermissions.CensusSurveyDelete)
            .ProducesEnvelope();
        group.MapGet("/variety-surveys", ListVarietyAsync).RequirePermission(AppPermissions.CensusSurveyList)
            .ProducesEnvelope<PagedResult<VarietySurveyRow>>();
        group.MapPost("/variety-surveys", SaveVarietyAsync).RequirePermission(AppPermissions.CensusSurveyAdd)
            .ProducesEnvelope();
        group.MapDelete("/variety-surveys/{id:int}", DeleteVarietyAsync).RequirePermission(AppPermissions.CensusSurveyDelete)
            .ProducesEnvelope();
        group.MapGet("/land-proportions", ListLandAsync).RequirePermission(AppPermissions.CensusSurveyList)
            .ProducesEnvelope<PagedResult<LandProportionRow>>();
        group.MapPost("/land-proportions", SaveLandAsync).RequirePermission(AppPermissions.CensusSurveyAdd)
            .ProducesEnvelope();
        group.MapDelete("/land-proportions/{id:int}", DeleteLandAsync).RequirePermission(AppPermissions.CensusSurveyDelete)
            .ProducesEnvelope();
        group.MapGet("/output-rankings", ListRankingAsync).RequirePermission(AppPermissions.CensusSurveyList)
            .ProducesEnvelope<PagedResult<OutputRankingRow>>();
        group.MapPost("/output-rankings", SaveRankingAsync).RequirePermission(AppPermissions.CensusSurveyAdd)
            .ProducesEnvelope();
        group.MapDelete("/output-rankings/{id:int}", DeleteRankingAsync).RequirePermission(AppPermissions.CensusSurveyDelete)
            .ProducesEnvelope();
        return app;
    }

    // ---- 保存/删除公共辅助(A-P2-3:五表原为五份复制粘贴,抽泛型复用) ----

    /// <summary>
    /// 泛型主键属性名(审查修复 2026-10-07 Q-8):五张普查数字表主键统一命名 Id,泛型保存/删除
    /// 经 EF.Property 按名取键。约定钉死:任何一表主键改名必须同步本常量(编译期不查,
    /// 运行期查询直接落空——改名时 grep 本常量逐一核对五表)。
    /// </summary>
    private const string EntityIdProperty = "Id";

    /// <summary>泛型保存:Id=0 新增(createNew 负责新实体初始字段),否则更新(map 回写字段)。行为与原分表实现一致。</summary>
    private static async Task<IResult> SaveAsync<TEntity>(
        XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct,
        int id, string auditModule, Func<TEntity> createNew, Action<TEntity> map, Func<string> auditDetail,
        Func<Task<string?>>? editGuard = null)
        where TEntity : class
    {
        var set = db.Set<TEntity>();
        var entity = id == 0 ? createNew() : await set.FirstOrDefaultAsync(x => EF.Property<int>(x!, EntityIdProperty) == id, ct);
        if (id != 0 && entity is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("记录不存在"));
        }

        // 编辑按请求内容补校验 edit 权限(M-9):POST 单端点承载新增/编辑,仅挂 add 会让仅持 add 的账号可改
        if (id != 0 && editGuard is not null && await editGuard() is { } denied)
        {
            return Results.Forbid();
        }

        map(entity!);
        if (id == 0)
        {
            set.Add(entity!);
        }

        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, auditModule, auditDetail());
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    /// <summary>泛型删除:describe 由实体生成审计明细文案。</summary>
    private static async Task<IResult> DeleteAsync<TEntity>(
        XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct,
        int id, string auditModule, Func<TEntity, string> describe)
        where TEntity : class
    {
        var set = db.Set<TEntity>();
        var entity = await set.FirstOrDefaultAsync(x => EF.Property<int>(x!, EntityIdProperty) == id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("记录不存在"));
        }

        set.Remove(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, auditModule, describe(entity));
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("删除成功"));
    }

    // ---- 行/请求模型(五表的紧凑形状;Id=0 即新增,统一 POST 保存) ----

    public sealed record AnnualStatRow(int Id, int? GeographyId, string? GeographyName, string Industry, int Year, long OutputValue, long Yield, long Area, int SortOrder, bool State, string? Memo);
    public sealed record AnnualStatSaveRequest(int Id, int? GeographyId, [Required] string Industry, int Year, long OutputValue, long Yield, long Area, int SortOrder = 0, string? Memo = null);

    public sealed record IndustrialAreaRow(int Id, int? GeographyId, string? GeographyName, string Industry, long Area, int SortOrder, bool State, string? Memo);
    public sealed record IndustrialAreaSaveRequest(int Id, int? GeographyId, [Required] string Industry, long Area, int SortOrder = 0, string? Memo = null);

    public sealed record VarietySurveyRow(int Id, int? GeographyId, string? GeographyName, int? PlantItemId, string? PlantItemName, string Industry, int Year, long OutputValue, long Yield, long Area, int SortOrder, bool State, string? Memo);
    public sealed record VarietySurveySaveRequest(int Id, int? GeographyId, int? PlantItemId, [Required] string Industry, int Year, long OutputValue, long Yield, long Area, int SortOrder = 0, string? Memo = null);

    public sealed record LandProportionRow(int Id, string TownName, long Area, int SortOrder, bool State, string? Memo);
    public sealed record LandProportionSaveRequest(int Id, [Required] string TownName, long Area, int SortOrder = 0, string? Memo = null);

    public sealed record OutputRankingRow(int Id, string Industry, long OutputValue, int SortOrder, bool State, string? Memo);
    public sealed record OutputRankingSaveRequest(int Id, [Required] string Industry, long OutputValue, int SortOrder = 0, string? Memo = null);

    // ---- 年度统计属性 ----

    private static async Task<IResult> ListAnnualAsync(XsBigDataDbContext db, CancellationToken ct, int page = 1, int pageSize = QueryLimits.PageSizeMedium, int? geographyId = null, string? industry = null, int? year = null)
    {
        Paging.Clamp(ref page, ref pageSize);
        var query = db.CensusAnnualStats.AsNoTracking();
        if (geographyId.HasValue) query = query.Where(x => x.GeographyId == geographyId.Value);
        if (!string.IsNullOrWhiteSpace(industry)) query = query.Where(x => x.Industry == industry);
        if (year.HasValue) query = query.Where(x => x.Year == year.Value);
        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(x => x.Year).ThenBy(x => x.SortOrder).ThenBy(x => x.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new AnnualStatRow(x.Id, x.GeographyId, x.Geography!.Name, x.Industry, x.Year, x.OutputValue, x.Yield, x.Area, x.SortOrder, x.State, x.Memo))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<AnnualStatRow>>.Ok(new PagedResult<AnnualStatRow>(items, total)));
    }

    private static Task<IResult> SaveAnnualAsync(AnnualStatSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct) =>
        SaveAsync<CensusAnnualStat>(db, http, audit, ct, req.Id, "普查-年度统计",
            () => new CensusAnnualStat { Industry = req.Industry, CreatorId = http.User.CurrentUserId, CreateTime = Infrastructure.BeijingClock.Now },
            e =>
            {
                e.GeographyId = req.GeographyId;
                e.Industry = req.Industry;
                e.Year = req.Year;
                e.OutputValue = req.OutputValue;
                e.Yield = req.Yield;
                e.Area = req.Area;
                e.SortOrder = req.SortOrder;
                e.Memo = req.Memo;
            },
            () => $"保存了 {req.Industry}-{req.Year}",
            editGuard: async () =>
            {
                if (!await http.HasPermissionAsync(AppPermissions.CensusSurveyEdit))
                {
                    return "无普查编辑权限";
                }

                // 2026-09-28 攻击面审查(B13):行政区划存在性校验,提交不存在 id 不再落 FK 500(对齐 SaveVariety)
                if (!await db.CensusGeographies.AnyAsync(g => g.Id == req.GeographyId, ct))
                {
                    return "行政区划不存在";
                }

                return null;
            });


    private static Task<IResult> DeleteAnnualAsync(int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct) =>
        DeleteAsync<CensusAnnualStat>(db, http, audit, ct, id, "普查-年度统计", e => $"删除了 {e.Industry}-{e.Year}");

    // ---- 产业面积 ----

    private static async Task<IResult> ListIndustrialAsync(XsBigDataDbContext db, CancellationToken ct, int page = 1, int pageSize = QueryLimits.PageSizeMediumLarge, int? geographyId = null, string? industry = null)
    {
        Paging.Clamp(ref page, ref pageSize);
        var query = db.CensusIndustrialAreas.AsNoTracking();
        if (geographyId.HasValue) query = query.Where(x => x.GeographyId == geographyId.Value);
        if (!string.IsNullOrWhiteSpace(industry)) query = query.Where(x => x.Industry == industry);
        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(x => x.Area).ThenBy(x => x.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new IndustrialAreaRow(x.Id, x.GeographyId, x.Geography!.Name, x.Industry, x.Area, x.SortOrder, x.State, x.Memo))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<IndustrialAreaRow>>.Ok(new PagedResult<IndustrialAreaRow>(items, total)));
    }

    private static Task<IResult> SaveIndustrialAsync(IndustrialAreaSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct) =>
        SaveAsync<CensusIndustrialArea>(db, http, audit, ct, req.Id, "普查-产业面积",
            () => new CensusIndustrialArea { Industry = req.Industry, CreatorId = http.User.CurrentUserId, CreateTime = Infrastructure.BeijingClock.Now },
            e =>
            {
                e.GeographyId = req.GeographyId;
                e.Industry = req.Industry;
                e.Area = req.Area;
                e.SortOrder = req.SortOrder;
                e.Memo = req.Memo;
            },
            () => $"保存了 {req.Industry}",
            editGuard: async () =>
            {
                if (!await http.HasPermissionAsync(AppPermissions.CensusSurveyEdit))
                {
                    return "无普查编辑权限";
                }

                // 2026-09-28 攻击面审查(B13):行政区划存在性校验,提交不存在 id 不再落 FK 500(对齐 SaveVariety)
                if (!await db.CensusGeographies.AnyAsync(g => g.Id == req.GeographyId, ct))
                {
                    return "行政区划不存在";
                }

                return null;
            });


    private static Task<IResult> DeleteIndustrialAsync(int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct) =>
        DeleteAsync<CensusIndustrialArea>(db, http, audit, ct, id, "普查-产业面积", e => $"删除了 {e.Industry}");

    // ---- 品种普查 ----

    private static async Task<IResult> ListVarietyAsync(XsBigDataDbContext db, CancellationToken ct, int page = 1, int pageSize = QueryLimits.PageSizeMedium, int? geographyId = null, string? industry = null, int? year = null)
    {
        Paging.Clamp(ref page, ref pageSize);
        var query = db.CensusVarietySurveys.AsNoTracking();
        if (geographyId.HasValue) query = query.Where(x => x.GeographyId == geographyId.Value);
        if (!string.IsNullOrWhiteSpace(industry)) query = query.Where(x => x.Industry == industry);
        if (year.HasValue) query = query.Where(x => x.Year == year.Value);
        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(x => x.Year).ThenBy(x => x.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new VarietySurveyRow(x.Id, x.GeographyId, x.Geography!.Name, x.PlantItemId, x.PlantItem!.Name, x.Industry, x.Year, x.OutputValue, x.Yield, x.Area, x.SortOrder, x.State, x.Memo))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<VarietySurveyRow>>.Ok(new PagedResult<VarietySurveyRow>(items, total)));
    }

    private static async Task<IResult> SaveVarietyAsync(VarietySurveySaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {

        // 编辑按请求内容补校验 edit 权限(M-9):同上,POST 单端点双权限拆分
        if (req.Id != 0 && !await http.HasPermissionAsync(AppPermissions.CensusSurveyEdit))
        {
            return Results.Forbid();
        }
        if (req.GeographyId.HasValue && !await db.CensusGeographies.AnyAsync(g => g.Id == req.GeographyId.Value, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("地理域不存在"));
        }

        if (req.PlantItemId.HasValue && !await db.CensusPlantItems.AnyAsync(p => p.Id == req.PlantItemId.Value, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("品种不存在"));
        }

        return await SaveAsync<CensusVarietySurvey>(db, http, audit, ct, req.Id, "普查-品种普查",
            () => new CensusVarietySurvey { Industry = req.Industry, CreatorId = http.User.CurrentUserId, CreateTime = Infrastructure.BeijingClock.Now },
            e =>
            {
                e.GeographyId = req.GeographyId;
                e.PlantItemId = req.PlantItemId;
                e.Industry = req.Industry;
                e.Year = req.Year;
                e.OutputValue = req.OutputValue;
                e.Yield = req.Yield;
                e.Area = req.Area;
                e.SortOrder = req.SortOrder;
                e.Memo = req.Memo;
            },
            () => $"保存了 {req.Industry}-{req.Year}");
    }

    private static Task<IResult> DeleteVarietyAsync(int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct) =>
        DeleteAsync<CensusVarietySurvey>(db, http, audit, ct, id, "普查-品种普查", e => $"删除了 {e.Industry}-{e.Year}");

    // ---- 土地占比 ----

    private static async Task<IResult> ListLandAsync(XsBigDataDbContext db, CancellationToken ct, int page = 1, int pageSize = QueryLimits.PageSizeMedium)
    {
        Paging.Clamp(ref page, ref pageSize);
        var query = db.CensusLandProportions.AsNoTracking();
        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(x => x.Area)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new LandProportionRow(x.Id, x.TownName, x.Area, x.SortOrder, x.State, x.Memo))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<LandProportionRow>>.Ok(new PagedResult<LandProportionRow>(items, total)));
    }

    private static Task<IResult> SaveLandAsync(LandProportionSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct) =>
        SaveAsync<CensusLandProportion>(db, http, audit, ct, req.Id, "普查-土地占比",
            () => new CensusLandProportion { TownName = req.TownName, CreatorId = http.User.CurrentUserId, CreateTime = Infrastructure.BeijingClock.Now },
            e =>
            {
                e.TownName = req.TownName;
                e.Area = req.Area;
                e.SortOrder = req.SortOrder;
                e.Memo = req.Memo;
            },
            () => $"保存了 {req.TownName}");

    private static Task<IResult> DeleteLandAsync(int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct) =>
        DeleteAsync<CensusLandProportion>(db, http, audit, ct, id, "普查-土地占比", e => $"删除了 {e.TownName}");

    // ---- 产值排行 ----

    private static async Task<IResult> ListRankingAsync(XsBigDataDbContext db, CancellationToken ct, int page = 1, int pageSize = QueryLimits.PageSizeMedium)
    {
        Paging.Clamp(ref page, ref pageSize);
        var query = db.CensusOutputRankings.AsNoTracking();
        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(x => x.OutputValue)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new OutputRankingRow(x.Id, x.Industry, x.OutputValue, x.SortOrder, x.State, x.Memo))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<OutputRankingRow>>.Ok(new PagedResult<OutputRankingRow>(items, total)));
    }

    private static Task<IResult> SaveRankingAsync(OutputRankingSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct) =>
        SaveAsync<CensusOutputRanking>(db, http, audit, ct, req.Id, "普查-产值排行",
            () => new CensusOutputRanking { Industry = req.Industry, CreatorId = http.User.CurrentUserId, CreateTime = Infrastructure.BeijingClock.Now },
            e =>
            {
                e.Industry = req.Industry;
                e.OutputValue = req.OutputValue;
                e.SortOrder = req.SortOrder;
                e.Memo = req.Memo;
            },
            () => $"保存了 {req.Industry}");

    private static Task<IResult> DeleteRankingAsync(int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct) =>
        DeleteAsync<CensusOutputRanking>(db, http, audit, ct, id, "普查-产值排行", e => $"删除了 {e.Industry}");

}
