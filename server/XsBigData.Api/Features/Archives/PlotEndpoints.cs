using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Archive;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Archives;

/// <summary>地块档案:分页查询 / 增改删 / 下拉项。设备挂接层。</summary>
public static class PlotEndpoints
{
    public static IEndpointRouteBuilder MapPlotEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/plots").WithTags("地块档案");

        group.MapGet("/", ListAsync).RequirePermission(AppPermissions.PlotList)
            .ProducesEnvelope<PagedResult<PlotRow>>()
            .WithDataScopeEnforced();
        group.MapGet("/items", ItemsAsync).RequireAuthorization(AppPermissions.DropdownPolicies.LedgerArchives)
            .ProducesEnvelope<IReadOnlyList<PlotItemRow>>()
            .WithDataScopeEnforced();
        group.MapPost("/", AddAsync).RequirePermission(AppPermissions.PlotAdd)
            .ProducesEnvelope<int>()
            .WithDataScopeEnforced();
        group.MapPut("/{id:int}", EditAsync).RequirePermission(AppPermissions.PlotEdit)
            .ProducesEnvelope()
            .WithDataScopeEnforced();
        group.MapPut("/{id:int}/state", SetStateAsync).RequirePermission(AppPermissions.PlotEdit)
            .ProducesEnvelope()
            .WithDataScopeEnforced();
        group.MapDelete("/{id:int}", DeleteAsync).RequirePermission(AppPermissions.PlotDelete)
            .ProducesEnvelope()
            .WithDataScopeEnforced();

        return app;
    }

    public sealed record PlotRow(
        int Id, int BaseId, string BaseName, string Name, string? Usage,
        double? Acreage, double? CenterLng, double? CenterLat, bool IsMonitor,
        bool State, int SortOrder, string? Memo, DateTime CreateTime);

    public sealed record PlotSaveRequest(
        [Required] int BaseId,
        [Required] string Name = null!,
        string? Usage = null,
        double? Acreage = null,
        double? CenterLng = null,
        double? CenterLat = null,
        bool IsMonitor = false,
        int SortOrder = 0,
        string? Memo = null);

    public sealed record SetStateRequest(bool State);

    private static async Task<IResult> ListAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct,
        int page = 1, int pageSize = QueryLimits.PageSizeSmall, string? keyword = null, int? baseId = null, bool? state = null)
    {
        Paging.Clamp(ref page, ref pageSize);
        var query = db.Plots.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            query = query.Where(p => EF.Functions.Like(p.Name, LikeEscape.ContainsPattern(keyword), @"\"));
        }

        if (baseId.HasValue)
        {
            query = query.Where(p => p.BaseId == baseId.Value);
        }

        // 按基地数据范围(地块直接挂基地;非全域用户只见关联集,全域选中基地则收窄)
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<Plot>(p => (int?)p.BaseId) is { } inScope)
        {
            query = query.Where(inScope);
        }

        if (state.HasValue)
        {
            query = query.Where(p => p.State == state.Value);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderBy(p => p.BaseId).ThenBy(p => p.SortOrder).ThenByDescending(p => p.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(p => new PlotRow(
                p.Id, p.BaseId, p.Base!.Name, p.Name, p.Usage, p.Acreage,
                p.CenterLng, p.CenterLat, p.IsMonitor, p.State, p.SortOrder, p.Memo, p.CreateTime))
            .ToListAsync(ct);

        return Results.Ok(ApiResponse<PagedResult<PlotRow>>.Ok(new PagedResult<PlotRow>(items, total)));
    }

    /// <summary>下拉项(仅启用);供设备挂接选择,非敏感数据故仅要求登录。按基地数据范围过滤。</summary>
    private static async Task<IResult> ItemsAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct, int? baseId = null)
    {
        var query = db.Plots.AsNoTracking().Where(p => p.State);
        if (baseId.HasValue)
        {
            query = query.Where(p => p.BaseId == baseId.Value);
        }

        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<Plot>(p => (int?)p.BaseId) is { } inScope)
        {
            query = query.Where(inScope);
        }

        var items = await query
            .OrderBy(p => p.SortOrder).ThenBy(p => p.Id)
            .Select(p => new PlotItemRow(p.Id, p.Name, p.BaseId))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<PlotItemRow>>.Ok(items));
    }

    /// <summary>地块下拉项(GET /api/plots/items)。</summary>
    public sealed record PlotItemRow(int Id, string Name, int BaseId);

    private static async Task<IResult> AddAsync(
        PlotSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        if (!await db.Bases.AnyAsync(b => b.Id == req.BaseId, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("所属基地不存在"));
        }

        // 写操作目标越权兜底:目标基地不在允许集 → 404
        if (!(await scopeCtx.GetAsync(ct)).CanWrite(req.BaseId))
        {
            return Results.NotFound();
        }

        if (await db.Plots.AnyAsync(p => p.BaseId == req.BaseId && p.Name == req.Name, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("该基地下已存在同名地块"));
        }

        var entity = new Plot
        {
            BaseId = req.BaseId,
            Name = req.Name,
            Usage = req.Usage,
            Acreage = req.Acreage,
            CenterLng = req.CenterLng,
            CenterLat = req.CenterLat,
            IsMonitor = req.IsMonitor,
            SortOrder = req.SortOrder,
            Memo = req.Memo,
            CreatorId = http.User.CurrentUserId,
            CreateTime = Infrastructure.BeijingClock.Now,
        };
        db.Plots.Add(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "地块档案", $"新增了地块 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResponse<int>.Ok(entity.Id, "新增成功"));
    }

    private static async Task<IResult> EditAsync(
        int id, PlotSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        // 编辑与新增同口径:所属基地必须存在(新增分支已有校验)
        if (!await db.Bases.AnyAsync(b => b.Id == req.BaseId, ct))
        {
            return Results.Ok(ApiResult.Fail("所属基地不存在"));
        }

        // 范围谓词直接进查询:允许集外地块与不存在同形返回(不泄露存在性)
        var dataScope = await scopeCtx.GetAsync(ct);
        IQueryable<Plot> loadQuery = db.Plots.Where(p => p.Id == id);
        if (dataScope.ToPredicate<Plot>(p => (int?)p.BaseId) is { } inScope)
        {
            loadQuery = loadQuery.Where(inScope);
        }

        var entity = await loadQuery.FirstOrDefaultAsync(ct);
        if (entity is null)
        {
            return Results.Ok(ApiResult.Fail("地块不存在"));
        }

        // 编辑可把地块迁出允许集(改挂其他基地),按目标归属校验
        if (!dataScope.CanWrite(req.BaseId))
        {
            return Results.NotFound();
        }

        if (await db.Plots.AnyAsync(p => p.BaseId == req.BaseId && p.Name == req.Name && p.Id != id, ct))
        {
            return Results.Ok(ApiResult.Fail("该基地下已存在同名地块"));
        }

        entity.BaseId = req.BaseId;
        entity.Name = req.Name;
        entity.Usage = req.Usage;
        entity.Acreage = req.Acreage;
        entity.CenterLng = req.CenterLng;
        entity.CenterLat = req.CenterLat;
        entity.IsMonitor = req.IsMonitor;
        entity.SortOrder = req.SortOrder;
        entity.Memo = req.Memo;
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "地块档案", $"编辑了地块 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    private static async Task<IResult> SetStateAsync(
        int id, SetStateRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        IQueryable<Plot> loadQuery = db.Plots.Where(p => p.Id == id);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<Plot>(p => (int?)p.BaseId) is { } inScope)
        {
            loadQuery = loadQuery.Where(inScope);
        }

        var entity = await loadQuery.FirstOrDefaultAsync(ct);
        if (entity is null)
        {
            return Results.Ok(ApiResult.Fail("地块不存在"));
        }

        entity.State = req.State;
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "地块档案",
            $"{(req.State ? "启用" : "禁用")}了地块 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok(req.State ? "已启用" : "已禁用"));
    }

    private static async Task<IResult> DeleteAsync(
        int id, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        IQueryable<Plot> loadQuery = db.Plots.Where(p => p.Id == id);
        if (await scopeCtx.GetAsync(ct) is { } dataScope
            && dataScope.ToPredicate<Plot>(p => (int?)p.BaseId) is { } inScope)
        {
            loadQuery = loadQuery.Where(inScope);
        }

        var entity = await loadQuery.FirstOrDefaultAsync(ct);
        if (entity is null)
        {
            return Results.Ok(ApiResult.Fail("地块不存在"));
        }

        if (await db.Sensors.AnyAsync(s => s.PlotId == id, ct)
            || await db.ControlDevices.AnyAsync(c => c.PlotId == id, ct)
            || await db.Cameras.AnyAsync(c => c.PlotId == id, ct))
        {
            return Results.Ok(ApiResult.Fail("该地块下仍挂接设备,请先迁移设备"));
        }

        db.Plots.Remove(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "地块档案", $"删除了地块 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok("删除成功"));
    }

}
