using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Devices;

/// <summary>通讯设备台账(M-2:标准 CRUD 由 LedgerCrud 泛型骨架注册,本文件只剩 DTO、下拉项与差异声明)。挂基地不挂地块;删除前校验传感/控制器引用。</summary>
public static class CommEndpoints
{
    public static IEndpointRouteBuilder MapCommEndpoints(this IEndpointRouteBuilder app)
    {
        var mapped = app.MapLedgerCrud(new LedgerSpec<CommDevice, CommRow, CommSaveRequest>
        {
            RoutePrefix = "/api/comms",
            Tag = "通讯设备",
            AuditLabel = "通讯设备",
            EntityNoun = "通讯设备",
            PermissionPrefix = "comm",
            DisablePermission = AppPermissions.CommDisable,
            ProjectTo = c => new CommRow(
                c.Id, c.Code, c.Name, c.ModelId, c.Model!.Name,
                c.SerialNumber, c.CodeAddress, c.Interval, c.BaseId, c.Base!.Name,
                c.CommState, c.State, c.SortOrder, c.Memo, c.CreateTime),
            SearchFilter = (query, keyword) =>
                query.Where(c => EF.Functions.Like(c.Name, LikeEscape.ContainsPattern(keyword), @"\")
                    || EF.Functions.Like(c.Code, LikeEscape.ContainsPattern(keyword), @"\")),
            ScopeFilter = (query, baseId) => query.Where(c => c.BaseId == baseId),
            // 按基地数据范围:通讯设备直接挂基地
            BasePath = c => (int?)c.BaseId,
            ResolveBaseAsync = (db, entity, ct) => Task.FromResult<int?>(entity.BaseId),
            ValidateAsync = (db, req, excludeId, ct) => LedgerCrud.CheckDuplicateAsync(
                db.CommDevices,
                c => c.Code == req.Code && (excludeId == null || c.Id != excludeId),
                "设备编号已存在", ct),
// 2026-09-28 攻击面审查(B13):引用型外键存在性校验,提交不存在 id 不再落 FK 500(对齐 SensorEndpoints)
            FkValidateAsync = async (db, req, ct) =>
            {
                if (!await db.DeviceModels.AnyAsync(m => m.Id == req.ModelId, ct))
                {
                    return "设备型号不存在";
                }
                if (!await db.Bases.AnyAsync(b => b.Id == req.BaseId, ct))
                {
                    return "所属基地不存在";
                }
                return null;
            },
            CreateEntity = (_, req) => new CommDevice
            {
                Code = req.Code,
                Name = req.Name,
                ModelId = req.ModelId,
                SerialNumber = req.SerialNumber,
                CodeAddress = req.CodeAddress,
                Interval = req.Interval,
                BaseId = req.BaseId,
                SortOrder = req.SortOrder,
                Memo = req.Memo,
            },
            ApplyEntity = (_, entity, req) =>
            {
                entity.Code = req.Code;
                entity.Name = req.Name;
                entity.ModelId = req.ModelId;
                entity.SerialNumber = req.SerialNumber;
                entity.CodeAddress = req.CodeAddress;
                entity.Interval = req.Interval;
                entity.BaseId = req.BaseId;
                entity.SortOrder = req.SortOrder;
                entity.Memo = req.Memo;
            },
            DeleteGuardAsync = async (db, id, ct) =>
                await db.Sensors.AnyAsync(s => s.CommDeviceId == id, ct)
                || await db.ControlDevices.AnyAsync(c => c.CommDeviceId == id, ct)
                    ? "仍有传感器/控制器挂接该通讯设备,请先迁移"
                    : null,
            Describe = c => $"{c.Name}({c.Code})",
        });

        MapItems(mapped);
        return mapped;
    }

    /// <summary>下拉项(启用),供传感/控制器页挂接选择;非敏感数据,挂台账设备下拉专用策略。按基地数据范围过滤。</summary>
    private static void MapItems(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/comms/items", async (
            XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct) =>
        {
            var query = db.CommDevices.AsNoTracking().Where(c => c.State);
            if (await scopeCtx.GetAsync(ct) is { } dataScope
                && dataScope.ToPredicate<CommDevice>(c => (int?)c.BaseId) is { } inScope)
            {
                query = query.Where(inScope);
            }

            var items = await query
                .OrderBy(c => c.SortOrder).ThenBy(c => c.Id)
                .Select(c => new CommItemRow(c.Id, c.Name, c.BaseId))
                .ToListAsync(ct);
            return Results.Ok(ApiResponse<IReadOnlyList<CommItemRow>>.Ok(items));
        }).RequireAuthorization(AppPermissions.DropdownPolicies.LedgerDevices)
        .ProducesEnvelope<IReadOnlyList<CommItemRow>>()
        .WithDataScopeEnforced();
    }

    /// <summary>通讯节点下拉项(GET /api/comms/items)。</summary>
    public sealed record CommItemRow(int Id, string Name, int BaseId);

    public sealed record CommRow(
        int Id, string Code, string Name, int ModelId, string ModelName,
        string? SerialNumber, string? CodeAddress, int? Interval, int BaseId, string BaseName,
        int? CommState, bool State, int SortOrder, string? Memo, DateTime CreateTime);

    public sealed record CommSaveRequest(
        [Required] string Code = null!,
        [Required] string Name = null!,
        [Range(1, int.MaxValue)] int ModelId = 0,
        string? SerialNumber = null,
        string? CodeAddress = null,
        int? Interval = null,
        [Range(1, int.MaxValue)] int BaseId = 0,
        int SortOrder = 0,
        string? Memo = null);
}
