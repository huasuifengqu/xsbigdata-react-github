using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Archive;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Archives;

/// <summary>基地档案:分页查询 / 增改删 / 下拉项。</summary>
public static class BaseEndpoints
{
    public static IEndpointRouteBuilder MapBaseEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/bases").WithTags("基地档案");

        group.MapGet("/", ListAsync).RequirePermission(AppPermissions.BaseList)
            .ProducesEnvelope<PagedResult<BaseRow>>()
            .WithDataScopeEnforced();
        group.MapGet("/items", ItemsAsync).RequireAuthorization(AppPermissions.DropdownPolicies.LedgerArchives)
            .ProducesEnvelope<IReadOnlyList<BaseItemRow>>()
            .WithDataScopeEnforced();
        group.MapPost("/", AddAsync).RequirePermission(AppPermissions.BaseAdd)
            .ProducesEnvelope<int>()
            .WithDataScopeEnforced();
        group.MapPut("/{id:int}", EditAsync).RequirePermission(AppPermissions.BaseEdit)
            .ProducesEnvelope()
            .WithDataScopeEnforced();
        group.MapPut("/{id:int}/state", SetStateAsync).RequirePermission(AppPermissions.BaseEdit)
            .ProducesEnvelope()
            .WithDataScopeEnforced();
        group.MapDelete("/{id:int}", DeleteAsync).RequirePermission(AppPermissions.BaseDelete)
            .ProducesEnvelope()
            .WithDataScopeEnforced();

        return app;
    }

    public sealed record BaseRow(
        int Id, string Name, string? Address, string? Contact, string? Phone,
        string? BriefIntro, bool State, int SortOrder, string? Memo,
        DateTime CreateTime, int PlotCount, string? Industry);

    public sealed record BaseSaveRequest(
        [Required] string Name = null!,
        string? Address = null,
        string? Contact = null,
        string? Phone = null,
        string? BriefIntro = null,
        int SortOrder = 0,
        string? Memo = null,
        string? Industry = null);

    private static bool TryParseIndustries(string? raw, out string? industry)
    {
        var names = (raw ?? "").Split([',', '，', '、'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Distinct().ToArray();
        industry = names.Length == 0 ? null : string.Join(",", names);
        return names.All(n => n is "粮油" or "蔬菜" or "茶果" or "花卉" or "水产" or "种业" or "中药");
    }

    public sealed record SetStateRequest(bool State);

    private static async Task<IResult> ListAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct,
        int page = 1, int pageSize = QueryLimits.PageSizeSmall, string? keyword = null, bool? state = null)
    {
        Paging.Clamp(ref page, ref pageSize);
        var query = db.Bases.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            query = query.Where(b => EF.Functions.Like(b.Name, LikeEscape.ContainsPattern(keyword), @"\"));
        }

        if (state.HasValue)
        {
            query = query.Where(b => b.State == state.Value);
        }

        // 按基地数据范围:基地清单仅按"是否全域"过滤(全域用户选了基地仍需全量列表供切换,不随 CurrentBaseId 收窄)
        if (await scopeCtx.GetAsync(ct) is { } dataScope && !dataScope.ScopeAll
            && dataScope.ToPredicate<Base>(b => (int?)b.Id) is { } inScope)
        {
            query = query.Where(inScope);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderBy(b => b.SortOrder).ThenByDescending(b => b.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(b => new BaseRow(
                b.Id, b.Name, b.Address, b.Contact, b.Phone, b.BriefIntro,
                b.State, b.SortOrder, b.Memo, b.CreateTime, b.Plots.Count, b.Industry))
            .ToListAsync(ct);

        return Results.Ok(ApiResponse<PagedResult<BaseRow>>.Ok(new PagedResult<BaseRow>(items, total)));
    }

    /// <summary>下拉项(仅启用,名称排序);供档案/设备页挂接选择,非敏感数据故仅要求登录。按基地数据范围过滤(同清单口径:仅按是否全域)。</summary>
    private static async Task<IResult> ItemsAsync(XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct)
    {
        var query = db.Bases.AsNoTracking().Where(b => b.State);
        if (await scopeCtx.GetAsync(ct) is { } dataScope && !dataScope.ScopeAll
            && dataScope.ToPredicate<Base>(b => (int?)b.Id) is { } inScope)
        {
            query = query.Where(inScope);
        }

        var items = await query
            .OrderBy(b => b.SortOrder).ThenBy(b => b.Id)
            .Select(b => new BaseItemRow(b.Id, b.Name))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<BaseItemRow>>.Ok(items));
    }

    /// <summary>基地下拉项(GET /api/bases/items)。</summary>
    public sealed record BaseItemRow(int Id, string Name);

    private static async Task<IResult> AddAsync(
        BaseSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        if (!TryParseIndustries(req.Industry, out var industry))
        {
            return Results.Ok(ApiResponse<object>.Fail("请选择有效的产业"));
        }
        if (await db.Bases.AnyAsync(b => b.Name == req.Name, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("基地名称已存在"));
        }

        // 审查 XS-NET-02:基地是全局档案,非全域用户新增会造出自己后续无法管理的全局资源,直接拒绝
        if (!(await scopeCtx.GetAsync(ct)).ScopeAll)
        {
            return Results.Ok(ApiResponse<object>.Fail("权限不足:基地为全局档案,仅全域用户可新增"));
        }

        var entity = new Base
        {
            Name = req.Name,
            Address = req.Address,
            Contact = req.Contact,
            Phone = req.Phone,
            BriefIntro = req.BriefIntro,
            Industry = industry,
            SortOrder = req.SortOrder,
            Memo = req.Memo,
            CreatorId = http.User.CurrentUserId,
            CreateTime = Infrastructure.BeijingClock.Now,
        };
        db.Bases.Add(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "基地档案", $"新增了基地 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResponse<int>.Ok(entity.Id, "新增成功"));
    }

    private static async Task<IResult> EditAsync(
        int id, BaseSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        // 审查 XS-NET-02:改/删/启停按裸 id 直查会绕过数据范围,统一叠加范围谓词(越权与不存在同形)
        var entity = await LoadInScopeAsync(db, scopeCtx, id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResult.Fail("基地不存在"));
        }

        if (!TryParseIndustries(req.Industry, out var industry))
        {
            return Results.Ok(ApiResponse<object>.Fail("请选择有效的产业"));
        }
        if (await db.Bases.AnyAsync(b => b.Name == req.Name && b.Id != id, ct))
        {
            return Results.Ok(ApiResult.Fail("基地名称已存在"));
        }

        entity.Name = req.Name;
        entity.Address = req.Address;
        entity.Contact = req.Contact;
        entity.Phone = req.Phone;
        entity.BriefIntro = req.BriefIntro;
        if (req.Industry is not null)
        {
            entity.Industry = industry;
        }
        entity.SortOrder = req.SortOrder;
        entity.Memo = req.Memo;
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "基地档案", $"编辑了基地 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    private static async Task<IResult> SetStateAsync(
        int id, SetStateRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        var entity = await LoadInScopeAsync(db, scopeCtx, id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResult.Fail("基地不存在"));
        }

        entity.State = req.State;
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "基地档案",
            $"{(req.State ? "启用" : "禁用")}了基地 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok(req.State ? "已启用" : "已禁用"));
    }

    private static async Task<IResult> DeleteAsync(
        int id, XsBigDataDbContext db, HttpContext http, AuditService audit,
        DataScopeContext scopeCtx, CancellationToken ct)
    {
        var entity = await LoadInScopeAsync(db, scopeCtx, id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResult.Fail("基地不存在"));
        }

        if (await db.Plots.AnyAsync(p => p.BaseId == id, ct))
        {
            return Results.Ok(ApiResult.Fail("该基地下仍有地块,请先删除或迁移地块"));
        }

        if (await db.CommDevices.AnyAsync(c => c.BaseId == id, ct) || await db.Dvrs.AnyAsync(d => d.BaseId == id, ct))
        {
            // 通讯设备/录像机均可编辑改挂其他基地(CommEndpoints/DvrEndpoints),删除前置给具体动作
            return Results.Ok(ApiResult.Fail("该基地下仍挂接通讯设备或录像机,请先迁移或删除设备"));
        }

        db.Bases.Remove(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "基地档案", $"删除了基地 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok("删除成功"));
    }

    /// <summary>按 id 加载基地并叠加数据范围谓词(审查 XS-NET-02:与清单/下拉同一语义收口,范围外与不存在同形)。</summary>
    private static async Task<Base?> LoadInScopeAsync(
        XsBigDataDbContext db, DataScopeContext scopeCtx, int id, CancellationToken ct)
    {
        var query = db.Bases.Where(b => b.Id == id);
        if (await scopeCtx.GetAsync(ct) is { } dataScope && !dataScope.ScopeAll
            && dataScope.ToPredicate<Base>(b => (int?)b.Id) is { } inScope)
        {
            query = query.Where(inScope);
        }

        return await query.FirstOrDefaultAsync(ct);
    }
}
