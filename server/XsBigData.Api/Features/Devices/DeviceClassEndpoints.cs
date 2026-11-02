using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Devices;

/// <summary>设备类别:全量查询(小表不分页) / 增改删 / 下拉项。两层树,前端平铺展示父类别名。</summary>
public static class DeviceClassEndpoints
{
    public static IEndpointRouteBuilder MapDeviceClassEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/device-classes").WithTags("设备类别");

        group.MapGet("/", ListAsync).RequirePermission(AppPermissions.DeviceClassList)
            .ProducesEnvelope<IReadOnlyList<ClassRow>>();
        // 2026-09-28(B14):下拉消费方是各台账设备表单,改挂 ledgerDevices 复合策略(任一
        // 台账/型号/类别 list 权限即可),替换过窄的 deviceModel:list;数据仅 Id/Name/DataUnit 级
        group.MapGet("/items", ItemsAsync)
            .RequireAuthorization(AppPermissions.DropdownPolicies.LedgerDevices)
            .ProducesEnvelope<IReadOnlyList<DeviceClassItemRow>>();
        group.MapPost("/", AddAsync).RequirePermission(AppPermissions.DeviceClassAdd)
            .AddIdempotencyKey()
            .ProducesEnvelope<int>();
        group.MapPut("/{id:int}", EditAsync).RequirePermission(AppPermissions.DeviceClassEdit)
            .ProducesEnvelope();
        group.MapDelete("/{id:int}", DeleteAsync).RequirePermission(AppPermissions.DeviceClassDelete)
            .ProducesEnvelope();

        return app;
    }

    public sealed record ClassRow(
        int Id, string Name, int? ParentId, string? ParentName, string? DataUnit,
        bool State, int SortOrder, string? Memo);

    public sealed record ClassSaveRequest(
        [Required] string Name = null!,
        int? ParentId = null,
        string? DataUnit = null,
        int SortOrder = 0,
        string? Memo = null);

    private static async Task<IResult> ListAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var items = await db.DeviceClasses.AsNoTracking()
            .OrderBy(c => c.SortOrder).ThenBy(c => c.Id)
            .Select(c => new ClassRow(
                c.Id, c.Name, c.ParentId, c.Parent != null ? c.Parent.Name : null,
                c.DataUnit, c.State, c.SortOrder, c.Memo))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<ClassRow>>.Ok(items));
    }

    /// <summary>下拉项(启用,含数据单位),供型号页/传感器页选择;非敏感数据仅要求登录。</summary>
    private static async Task<IResult> ItemsAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var items = await db.DeviceClasses.AsNoTracking()
            .Where(c => c.State)
            .OrderBy(c => c.SortOrder).ThenBy(c => c.Id)
            .Select(c => new DeviceClassItemRow(c.Id, c.Name, c.DataUnit))
            .ToListAsync(ct);
        return Results.Ok(ApiResponse<IReadOnlyList<DeviceClassItemRow>>.Ok(items));
    }

    /// <summary>设备类别下拉项(GET /api/device-classes/items)。</summary>
    public sealed record DeviceClassItemRow(int Id, string Name, string? DataUnit);

    private static async Task<IResult> AddAsync(
        ClassSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        if (await db.DeviceClasses.AnyAsync(c => c.Name == req.Name, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("类别名称已存在"));
        }

        if (req.ParentId is not null && !await db.DeviceClasses.AnyAsync(c => c.Id == req.ParentId, ct))
        {
            return Results.Ok(ApiResponse<object>.Fail("父类别不存在"));
        }

        var entity = new DeviceClass
        {
            Name = req.Name,
            ParentId = req.ParentId,
            DataUnit = req.DataUnit,
            SortOrder = req.SortOrder,
            Memo = req.Memo,
            CreatorId = http.User.CurrentUserId,
            CreateTime = Infrastructure.BeijingClock.Now,
        };
        db.DeviceClasses.Add(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "设备类别", $"新增了类别 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResponse<int>.Ok(entity.Id, "新增成功"));
    }

    private static async Task<IResult> EditAsync(
        int id, ClassSaveRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var entity = await db.DeviceClasses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResult.Fail("类别不存在"));
        }

        if (await db.DeviceClasses.AnyAsync(c => c.Name == req.Name && c.Id != id, ct))
        {
            return Results.Ok(ApiResult.Fail("类别名称已存在"));
        }

        // 不允许把自己/直接子类设为父级,避免环(两层树,查一层即可)
        if (req.ParentId == id)
        {
            return Results.Ok(ApiResult.Fail("父类别不能是自己"));
        }

        if (req.ParentId is not null
            && await db.DeviceClasses.AnyAsync(c => c.Id == req.ParentId && c.ParentId == id, ct))
        {
            return Results.Ok(ApiResult.Fail("父类别不能是自己的子类别"));
        }

        entity.Name = req.Name;
        entity.ParentId = req.ParentId;
        entity.DataUnit = req.DataUnit;
        entity.SortOrder = req.SortOrder;
        entity.Memo = req.Memo;
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "设备类别", $"编辑了类别 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok("保存成功"));
    }

    private static async Task<IResult> DeleteAsync(
        int id, XsBigDataDbContext db, HttpContext http, AuditService audit, CancellationToken ct)
    {
        var entity = await db.DeviceClasses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (entity is null)
        {
            return Results.Ok(ApiResult.Fail("类别不存在"));
        }

        if (await db.DeviceClasses.AnyAsync(c => c.ParentId == id, ct))
        {
            return Results.Ok(ApiResult.Fail("该类别下仍有子类别,请先删除子类别"));
        }

        if (await db.DeviceModels.AnyAsync(m => m.ClassId == id, ct))
        {
            // 型号可编辑改挂其他类别(DeviceModelEndpoints),删除前置给具体动作
            return Results.Ok(ApiResult.Fail("该类别下仍有设备型号,请先删除或迁移设备型号"));
        }

        db.DeviceClasses.Remove(entity);
        audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, "设备类别", $"删除了类别 {entity.Name}");
        await db.SaveChangesAsync(ct);

        return Results.Ok(ApiResult.Ok("删除成功"));
    }

}
