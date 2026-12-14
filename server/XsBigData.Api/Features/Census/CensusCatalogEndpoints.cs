using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Census;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Census;

/// <summary>普查目录族:地理域树 / 品种类别树 / 品种库。供普查表单与大屏下拉选择。</summary>
public static class CensusCatalogEndpoints
{
    public static IEndpointRouteBuilder MapCensusCatalogEndpoints(this IEndpointRouteBuilder app)
    {
        var geo = app.MapGroup("/api/census/geographies").WithTags("普查-地理域");
        // 下拉收敛(补充报告 B4):地理域树被普查各管理页表单共用,用 OR 复合策略
        geo.MapGet("/tree", GeoTreeAsync).RequireAuthorization(AppPermissions.DropdownPolicies.CensusCatalogs)
            .ProducesEnvelope<IReadOnlyList<GeographyNode>>();
        geo.MapPost("/", GeoSaveAsync).RequirePermission(AppPermissions.CensusCatalogAdd)
            .ProducesEnvelope();
        geo.MapDelete("/{id:int}", GeoDeleteAsync).RequirePermission(AppPermissions.CensusCatalogDelete)
            .ProducesEnvelope();

        var plant = app.MapGroup("/api/census/plants").WithTags("普查-品种库");
        // 无前端调用方,按所属模块最严收敛
        plant.MapGet("/categories", CategoryTreeAsync).RequirePermission(AppPermissions.CensusCatalogList)
            .ProducesEnvelope<IReadOnlyList<CategoryNode>>();
        plant.MapPost("/categories", CategorySaveAsync).RequirePermission(AppPermissions.CensusCatalogAdd)
            .ProducesEnvelope();
        plant.MapDelete("/categories/{id:int}", CategoryDeleteAsync).RequirePermission(AppPermissions.CensusCatalogDelete)
            .ProducesEnvelope();
        plant.MapGet("/", PlantListAsync).RequirePermission(AppPermissions.CensusCatalogList)
            .ProducesEnvelope<PagedResult<PlantItemRow>>();
        // 品种下拉被普查品种/统计页共用,用 OR 复合策略
        plant.MapGet("/items", PlantItemsAsync).RequireAuthorization(AppPermissions.DropdownPolicies.CensusCatalogs)
            .ProducesEnvelope<IReadOnlyList<PlantItemOptionRow>>();
        plant.MapPost("/", PlantSaveAsync).RequirePermission(AppPermissions.CensusCatalogAdd)
            .ProducesEnvelope();
        plant.MapDelete("/{id:int}", PlantDeleteAsync).RequirePermission(AppPermissions.CensusCatalogDelete)
            .ProducesEnvelope();

        return app;
    }

    // ---- 地理域 ----

    public sealed record GeographyNode(int Id, int? ParentId, string Name, long Area, int SortOrder, bool State);
    public sealed record GeographySaveRequest(int Id, int? ParentId, [Required] string Name, long Area = 0, int SortOrder = 0, string? Memo = null);

    private static async Task<IResult> GeoTreeAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var nodes = await db.CensusGeographies.AsNoTracking()
            .Where(g => g.State)
            .OrderBy(g => g.SortOrder).ThenBy(g => g.Id)
            .Select(g => new GeographyNode(g.Id, g.ParentId, g.Name, g.Area, g.SortOrder, g.State))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<object>.Ok(nodes));
    }

    private static async Task<IResult> GeoSaveAsync(GeographySaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {

        // 编辑按请求内容补校验 edit 权限(M-9):POST 单端点承载新增/编辑,仅挂 add 会让仅持 add 的账号可改名
        if (req.Id != 0 && !await http.HasPermissionAsync(AppPermissions.CensusCatalogEdit))
        {
            return Results.Forbid();
        }
        if (req.ParentId.HasValue && !await db.CensusGeographies.AnyAsync(g => g.Id == req.ParentId.Value, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("上级地理域不存在"));
        }

        if (req.Id != 0 && req.ParentId == req.Id)
        {
            return Results.Ok(ApiResponse<object>.Fail("上级不能是自身"));
        }

        var entity = req.Id == 0
            ? new CensusGeography { Name = req.Name, CreatorId = http.User.CurrentUserId, CreateTime = Infrastructure.BeijingClock.Now }
            : await db.CensusGeographies.FirstOrDefaultAsync(g => g.Id == req.Id, ct);
        if (req.Id != 0 && entity is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("地理域不存在"));
        }

        entity!.ParentId = req.ParentId;
        entity.Name = req.Name;
        entity.Area = req.Area;
        entity.SortOrder = req.SortOrder;
        entity.Memo = req.Memo;
        if (entity.Id == 0)
        {
            db.CensusGeographies.Add(entity);
        }

        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "普查-地理域", $"保存了 {req.Name}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    private static async Task<IResult> GeoDeleteAsync(int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var entity = await db.CensusGeographies.FirstOrDefaultAsync(g => g.Id == id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("地理域不存在"));
        }

        if (await db.CensusGeographies.AnyAsync(g => g.ParentId == id, ct)
            || await db.CensusEntities.AnyAsync(e => e.GeographyId == id, ct)
            || await db.CensusAnnualStats.AnyAsync(s => s.GeographyId == id, ct)
            || await db.CensusIndustrialAreas.AnyAsync(a => a.GeographyId == id, ct)
            || await db.CensusVarietySurveys.AnyAsync(v => v.GeographyId == id, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("该地理域下仍有子域或普查数据,请先处理"));
        }

        db.CensusGeographies.Remove(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "普查-地理域", $"删除了 {entity.Name}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("删除成功"));
    }

    // ---- 品种类别 ----

    public sealed record CategoryNode(int Id, int? ParentId, string Name, bool IsLeaf, int SortOrder, bool State);
    public sealed record CategorySaveRequest(int Id, int? ParentId, [Required] string Name, bool IsLeaf = true, int SortOrder = 0, string? Memo = null);

    private static async Task<IResult> CategoryTreeAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var nodes = await db.CensusPlantCategories.AsNoTracking()
            .Where(c => c.State)
            .OrderBy(c => c.SortOrder).ThenBy(c => c.Id)
            .Select(c => new CategoryNode(c.Id, c.ParentId, c.Name, c.IsLeaf, c.SortOrder, c.State))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<object>.Ok(nodes));
    }

    private static async Task<IResult> CategorySaveAsync(CategorySaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {

        // 编辑按请求内容补校验 edit 权限(M-9):POST 单端点承载新增/编辑,仅挂 add 会让仅持 add 的账号可改
        if (req.Id != 0 && !await http.HasPermissionAsync(AppPermissions.CensusCatalogEdit))
        {
            return Results.Forbid();
        }
        if (req.ParentId.HasValue && !await db.CensusPlantCategories.AnyAsync(c => c.Id == req.ParentId.Value, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("上级类别不存在"));
        }

        if (req.Id != 0 && req.ParentId.HasValue)
        {
            var parents = await db.CensusPlantCategories.AsNoTracking().ToDictionaryAsync(c => c.Id, c => c.ParentId, ct);
            var visited = new HashSet<int> { req.Id };
            var current = req.ParentId;
            while (current is int id)
            {
                if (!visited.Add(id))
                {
                    return Results.Ok(ApiResponse<object>.Fail(req.ParentId == req.Id ? "上级不能是自身" : "上级不能是下级类别"));
                }
                current = parents.GetValueOrDefault(id);
            }
        }

        var entity = req.Id == 0
            ? new CensusPlantCategory { Name = req.Name, CreatorId = http.User.CurrentUserId, CreateTime = Infrastructure.BeijingClock.Now }
            : await db.CensusPlantCategories.FirstOrDefaultAsync(c => c.Id == req.Id, ct);
        if (req.Id != 0 && entity is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("类别不存在"));
        }

        entity!.ParentId = req.ParentId;
        entity.Name = req.Name;
        entity.IsLeaf = req.IsLeaf;
        entity.SortOrder = req.SortOrder;
        entity.Memo = req.Memo ?? entity.Memo;
        if (entity.Id == 0)
        {
            db.CensusPlantCategories.Add(entity);
        }

        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "普查-品种类别", $"保存了 {req.Name}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    private static async Task<IResult> CategoryDeleteAsync(int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var entity = await db.CensusPlantCategories.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("类别不存在"));
        }

        if (await db.CensusPlantCategories.AnyAsync(c => c.ParentId == id, ct)
            || await db.CensusPlantItems.AnyAsync(p => p.CategoryId == id, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("该类别下仍有子类或品种,请先处理"));
        }

        db.CensusPlantCategories.Remove(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "普查-品种类别", $"删除了 {entity.Name}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("删除成功"));
    }

    // ---- 品种库 ----

    public sealed record PlantItemRow(int Id, string Name, int? CategoryId, string? CategoryName, int? Year, long? OutputValue, long? Yield, string? UnitValue, string? UnitYield, int SortOrder, bool State, string? Memo);
    public sealed record PlantItemSaveRequest(
        int Id, [Required] string Name, int? CategoryId = null, int? Year = null,
        long? OutputValue = null, long? Yield = null, string? UnitValue = null, string? UnitYield = null,
        string? Image = null, int SortOrder = 0, string? Memo = null);

    private static async Task<IResult> PlantListAsync(XsBigDataDbContext db, CancellationToken ct, int page = 1, int pageSize = QueryLimits.PageSizeMedium, string? keyword = null, int? categoryId = null)
    {
        Paging.Clamp(ref page, ref pageSize);
        var query = db.CensusPlantItems.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            query = query.Where(p => EF.Functions.Like(p.Name, LikeEscape.ContainsPattern(keyword), @"\"));
        }

        if (categoryId.HasValue)
        {
            query = query.Where(p => p.CategoryId == categoryId.Value);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderBy(p => p.SortOrder).ThenBy(p => p.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(p => new PlantItemRow(p.Id, p.Name, p.CategoryId, p.Category!.Name, p.Year, p.OutputValue, p.Yield, p.UnitValue, p.UnitYield, p.SortOrder, p.State, p.Memo))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<PlantItemRow>>.Ok(new PagedResult<PlantItemRow>(items, total)));
    }

    /// <summary>下拉项(仅启用):品种普查表单选择用。</summary>
    private static async Task<IResult> PlantItemsAsync(XsBigDataDbContext db, CancellationToken ct, int? categoryId = null)
    {
        var query = db.CensusPlantItems.AsNoTracking().Where(p => p.State);
        if (categoryId.HasValue)
        {
            query = query.Where(p => p.CategoryId == categoryId.Value);
        }

        var items = await query.OrderBy(p => p.SortOrder).ThenBy(p => p.Id)
            .Select(p => new PlantItemOptionRow(p.Id, p.Name, p.CategoryId))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<PlantItemOptionRow>>.Ok(items));
    }

    /// <summary>品种下拉项(GET /api/census/plants/items)。</summary>
    public sealed record PlantItemOptionRow(int Id, string Name, int? CategoryId);

    private static async Task<IResult> PlantSaveAsync(PlantItemSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {

        // 编辑按请求内容补校验 edit 权限(M-9):POST 单端点承载新增/编辑,仅挂 add 会让仅持 add 的账号可改
        if (req.Id != 0 && !await http.HasPermissionAsync(AppPermissions.CensusCatalogEdit))
        {
            return Results.Forbid();
        }
        if (req.CategoryId.HasValue && req.CategoryId != 0 && !await db.CensusPlantCategories.AnyAsync(c => c.Id == req.CategoryId.Value, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("品种类别不存在"));
        }

        var entity = req.Id == 0
            ? new CensusPlantItem { Name = req.Name, CreatorId = http.User.CurrentUserId, CreateTime = Infrastructure.BeijingClock.Now }
            : await db.CensusPlantItems.FirstOrDefaultAsync(p => p.Id == req.Id, ct);
        if (req.Id != 0 && entity is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("品种不存在"));
        }

        entity!.Name = req.Name;
        // 旧客户端未提交类别、单位和图片。显式传 0 才解除类别关联。
        if (req.CategoryId.HasValue)
        {
            entity.CategoryId = req.CategoryId == 0 ? null : req.CategoryId;
        }
        entity.Year = req.Year;
        entity.OutputValue = req.OutputValue;
        entity.Yield = req.Yield;
        entity.UnitValue = req.UnitValue ?? entity.UnitValue;
        entity.UnitYield = req.UnitYield ?? entity.UnitYield;
        entity.Image = req.Image ?? entity.Image;
        // 旧版编辑表单固定发送排序 0，且没有任何扩展字段。
        if (req.Id == 0 || req.SortOrder != 0 || req.CategoryId.HasValue || req.UnitValue is not null || req.UnitYield is not null)
        {
            entity.SortOrder = req.SortOrder;
        }
        entity.Memo = req.Memo;
        if (entity.Id == 0)
        {
            db.CensusPlantItems.Add(entity);
        }

        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "普查-品种库", $"保存了 {req.Name}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    private static async Task<IResult> PlantDeleteAsync(int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var entity = await db.CensusPlantItems.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("品种不存在"));
        }

        if (await db.CensusVarietySurveys.AnyAsync(v => v.PlantItemId == id, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("该品种仍有品种普查记录,请先处理"));
        }

        db.CensusPlantItems.Remove(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "普查-品种库", $"删除了 {entity.Name}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("删除成功"));
    }

}
