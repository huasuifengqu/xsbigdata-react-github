using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using XsBigData.Api.Features.Statistics;
using XsBigData.Api.Domain.Census;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Census;

/// <summary>经营主体档案:分页查询 / 增改删 / 下拉项。大屏主体分布与地图打点的数据源。</summary>
public static class CensusEntityEndpoints
{
    public static IEndpointRouteBuilder MapCensusEntityEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/census/entities").WithTags("普查-经营主体");

        group.MapGet("/", ListAsync).RequirePermission(AppPermissions.CensusEntityList)
            .ProducesEnvelope<PagedResult<CensusEntityRow>>();
        group.MapGet("/items", ItemsAsync).RequirePermission(AppPermissions.CensusEntityList)
            .ProducesEnvelope<IReadOnlyList<CensusEntityItemRow>>();
        group.MapPost("/", AddAsync).RequirePermission(AppPermissions.CensusEntityAdd)
            .ProducesEnvelope<int>();
        group.MapPut("/{id:int}", EditAsync).RequirePermission(AppPermissions.CensusEntityEdit)
            .ProducesEnvelope();
        group.MapDelete("/{id:int}", DeleteAsync).RequirePermission(AppPermissions.CensusEntityDelete)
            .ProducesEnvelope();

        return app;
    }

    public sealed record CensusEntityRow(
        int Id, string Name, int? GeographyId, string? GeographyName, string? Industry, string? EntityType,
        string? Varieties, long? Area, string? LegalPerson, string? Address, string? Brand,
        string? Authentication, string? Level, bool State, int SortOrder, string? Memo, DateTime CreateTime,
        string? Lat,
        string? Lon,
        string? FarmCode,
        string? AwardingBodies,
        string? ShowTime,
        string? Content,
        long? SeedYieldTotal,
        long? ProductYieldTotal,
        long? SeedSaleNumTotal,
        long? ProductSaleNumTotal,
        long? SeedSaleMoneyTotal,
        long? ProductSaleMoneyTotal,
        string? SeedYieldUnit,
        string? ProductYieldUnit,
        string? SeedSaleNumUnit,
        string? ProductSaleNumUnit);

    public sealed record CensusEntitySaveRequest(
        [Required] string Name = null!,
        int? GeographyId = null,
        string? Industry = null,
        string? EntityType = null,
        string? Varieties = null,
        long? Area = null,
        string? LegalPerson = null,
        string? Address = null,
        string? Lat = null,
        string? Lon = null,
        string? Brand = null,
        string? Authentication = null,
        string? Level = null,
        string? FarmCode = null,
        string? AwardingBodies = null,
        string? ShowTime = null,
        string? Content = null,
        string? Images = null,
        long? SeedYieldTotal = null,
        long? ProductYieldTotal = null,
        long? SeedSaleNumTotal = null,
        long? ProductSaleNumTotal = null,
        long? SeedSaleMoneyTotal = null,
        long? ProductSaleMoneyTotal = null,
        string? SeedYieldUnit = null,
        string? ProductYieldUnit = null,
        string? SeedSaleNumUnit = null,
        string? ProductSaleNumUnit = null,
        int SortOrder = 0,
        string? Memo = null,
        bool UpdateDetails = false);

    private static async Task<IResult> ListAsync(
        XsBigDataDbContext db, IMemoryCache cache, IServiceScopeFactory scopes, CancellationToken ct,
        int page = 1, int pageSize = QueryLimits.PageSizeSmall, string? keyword = null, int? geographyId = null,
        string? industry = null, bool? state = null, string? entityType = null)
    {
        Paging.Clamp(ref page, ref pageSize);
        var query = db.CensusEntities.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            query = query.Where(e => EF.Functions.Like(e.Name, LikeEscape.ContainsPattern(keyword), @"\")
                || EF.Functions.Like(e.LegalPerson, LikeEscape.ContainsPattern(keyword), @"\"));
        }

        if (geographyId.HasValue)
        {
            query = query.Where(e => e.GeographyId == geographyId.Value);
        }

        if (!string.IsNullOrWhiteSpace(industry))
        {
            var code = IndustryDictionary.ToCode(await IndustryDictionary.GetNamesAsync(cache, scopes), industry);
            query = query.Where(e => e.Industry == industry || e.Industry == code);
        }
        if (!string.IsNullOrWhiteSpace(entityType))
        {
            query = query.Where(e => e.EntityType == entityType);
        }

        if (state.HasValue)
        {
            query = query.Where(e => e.State == state.Value);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderBy(e => e.SortOrder).ThenBy(e => e.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(e => new CensusEntityRow(
                e.Id, e.Name, e.GeographyId, e.Geography!.Name, e.Industry, e.EntityType,
                e.Varieties, e.Area, e.LegalPerson, e.Address, e.Brand,
                e.Authentication, e.Level, e.State, e.SortOrder, e.Memo, e.CreateTime,
                e.Lat,
                e.Lon,
                e.FarmCode,
                e.AwardingBodies,
                e.ShowTime,
                e.Content,
                e.SeedYieldTotal,
                e.ProductYieldTotal,
                e.SeedSaleNumTotal,
                e.ProductSaleNumTotal,
                e.SeedSaleMoneyTotal,
                e.ProductSaleMoneyTotal,
                e.SeedYieldUnit,
                e.ProductYieldUnit,
                e.SeedSaleNumUnit,
                e.ProductSaleNumUnit))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<PagedResult<CensusEntityRow>>.Ok(new PagedResult<CensusEntityRow>(items, total)));
    }

    /// <summary>下拉项(仅启用):大屏主体分布/名录选择用。</summary>
    private static async Task<IResult> ItemsAsync(
        XsBigDataDbContext db, CancellationToken ct, int? geographyId = null, string? industry = null)
    {
        var query = db.CensusEntities.AsNoTracking().Where(e => e.State);
        if (geographyId.HasValue)
        {
            query = query.Where(e => e.GeographyId == geographyId.Value);
        }

        if (!string.IsNullOrWhiteSpace(industry))
        {
            query = query.Where(e => e.Industry == industry);
        }

        var items = await query
            .OrderBy(e => e.SortOrder).ThenBy(e => e.Id)
            .Select(e => new CensusEntityItemRow(e.Id, e.Name, e.GeographyId, e.Industry, e.Lat, e.Lon))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<CensusEntityItemRow>>.Ok(items));
    }

    /// <summary>经营主体下拉项(GET /api/census/entities/items)。</summary>
    public sealed record CensusEntityItemRow(
        int Id, string Name, int? GeographyId, string? Industry, string? Lat, string? Lon);

    private static async Task<IResult> AddAsync(
        CensusEntitySaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        if (req.GeographyId.HasValue && !await db.CensusGeographies.AnyAsync(g => g.Id == req.GeographyId.Value, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("所属地理域不存在"));
        }

        var entity = new CensusEntity
        {
            Name = req.Name,
            GeographyId = req.GeographyId,
            Industry = req.Industry,
            EntityType = req.EntityType,
            Varieties = req.Varieties,
            Area = req.Area,
            LegalPerson = req.LegalPerson,
            Address = req.Address,
            Lat = req.Lat,
            Lon = req.Lon,
            Brand = req.Brand,
            Authentication = req.Authentication,
            Level = req.Level,
            FarmCode = req.FarmCode,
            AwardingBodies = req.AwardingBodies,
            ShowTime = req.ShowTime,
            Content = req.Content,
            Images = req.Images,
            SeedYieldTotal = req.SeedYieldTotal,
            ProductYieldTotal = req.ProductYieldTotal,
            SeedSaleNumTotal = req.SeedSaleNumTotal,
            ProductSaleNumTotal = req.ProductSaleNumTotal,
            SeedSaleMoneyTotal = req.SeedSaleMoneyTotal,
            ProductSaleMoneyTotal = req.ProductSaleMoneyTotal,
            SeedYieldUnit = req.SeedYieldUnit,
            ProductYieldUnit = req.ProductYieldUnit,
            SeedSaleNumUnit = req.SeedSaleNumUnit,
            ProductSaleNumUnit = req.ProductSaleNumUnit,
            SortOrder = req.SortOrder,
            Memo = req.Memo,
            CreatorId = http.User.CurrentUserId,
            CreateTime = Infrastructure.BeijingClock.Now,
        };
        db.CensusEntities.Add(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "普查-经营主体", $"新增了经营主体 {entity.Name}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResponse<int>.Ok(entity.Id, "新增成功"));
    }

    private static async Task<IResult> EditAsync(
        int id, CensusEntitySaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var entity = await db.CensusEntities.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("经营主体不存在"));
        }

        if (req.GeographyId.HasValue && !await db.CensusGeographies.AnyAsync(g => g.Id == req.GeographyId.Value, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("所属地理域不存在"));
        }

        entity.Name = req.Name;
        entity.GeographyId = req.GeographyId;
        entity.Industry = req.Industry;
        entity.EntityType = req.EntityType ?? entity.EntityType;
        entity.Varieties = req.Varieties;
        entity.Area = req.Area;
        entity.LegalPerson = req.LegalPerson;
        entity.Address = req.Address;
        // 兼容旧版摘要表单，旧页面没有取回详细资料，保存时会发送空值。
        string? Text(string? value, string? saved) => req.UpdateDetails || !string.IsNullOrEmpty(value) ? value : saved;
        long? Number(long? value, long? saved) => req.UpdateDetails ? value : value ?? saved;
        entity.Lat = Text(req.Lat, entity.Lat);
        entity.Lon = Text(req.Lon, entity.Lon);
        entity.Brand = req.Brand;
        entity.Authentication = Text(req.Authentication, entity.Authentication);
        entity.Level = Text(req.Level, entity.Level);
        entity.FarmCode = Text(req.FarmCode, entity.FarmCode);
        entity.AwardingBodies = Text(req.AwardingBodies, entity.AwardingBodies);
        entity.ShowTime = Text(req.ShowTime, entity.ShowTime);
        entity.Content = Text(req.Content, entity.Content);
        entity.Images = req.Images ?? entity.Images;
        entity.SeedYieldTotal = Number(req.SeedYieldTotal, entity.SeedYieldTotal);
        entity.ProductYieldTotal = Number(req.ProductYieldTotal, entity.ProductYieldTotal);
        entity.SeedSaleNumTotal = Number(req.SeedSaleNumTotal, entity.SeedSaleNumTotal);
        entity.ProductSaleNumTotal = Number(req.ProductSaleNumTotal, entity.ProductSaleNumTotal);
        entity.SeedSaleMoneyTotal = Number(req.SeedSaleMoneyTotal, entity.SeedSaleMoneyTotal);
        entity.ProductSaleMoneyTotal = Number(req.ProductSaleMoneyTotal, entity.ProductSaleMoneyTotal);
        entity.SeedYieldUnit = Text(req.SeedYieldUnit, entity.SeedYieldUnit);
        entity.ProductYieldUnit = Text(req.ProductYieldUnit, entity.ProductYieldUnit);
        entity.SeedSaleNumUnit = Text(req.SeedSaleNumUnit, entity.SeedSaleNumUnit);
        entity.ProductSaleNumUnit = Text(req.ProductSaleNumUnit, entity.ProductSaleNumUnit);
        entity.SortOrder = req.SortOrder;
        entity.Memo = req.Memo;
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "普查-经营主体", $"编辑了经营主体 {entity.Name}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    private static async Task<IResult> DeleteAsync(
        int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var entity = await db.CensusEntities.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResponse<object>.Fail("经营主体不存在"));
        }

        db.CensusEntities.Remove(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "普查-经营主体", $"删除了经营主体 {entity.Name}");
        await db.SaveChangesAsync(ct);
        return Results.Ok(ApiResult.Ok("删除成功"));
    }

}
