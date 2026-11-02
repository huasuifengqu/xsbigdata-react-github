using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Devices;

/// <summary>
/// 设备型号台账(M-2:增改删由 LedgerCrud 泛型骨架注册;
/// 清单保留手写——带 DeviceCategory 枚举过滤,骨架统一参数不覆盖;下拉项同样手写)。
/// 删除前校验五类设备引用。
/// </summary>
public static class DeviceModelEndpoints
{
    public static IEndpointRouteBuilder MapDeviceModelEndpoints(this IEndpointRouteBuilder app)
    {
        var mapped = app.MapLedgerCrud(new LedgerSpec<DeviceModel, ModelRow, ModelSaveRequest>
        {
            RoutePrefix = "/api/device-models",
            Tag = "设备型号",
            AuditLabel = "设备型号",
            EntityNoun = "型号",
            PermissionPrefix = "deviceModel",
            // B-2:实体虽带 State 字段,但那是历史遗留——全系统仅 MapItems 下拉过滤(m.State)消费它,
            // 型号无启停语义(状态随设备生命周期):deviceModel:enable/disable 权限码未注册、前端无启停按钮、
            // 故此处不设 DisablePermission(骨架约定:null = 不挂 /state 端点),与收敛前手写一致。
            // 若未来要开放型号启停,必须三处同改:注册权限码 + 此处设 DisablePermission + 前端补按钮,
            // 否则禁用操作将只受 enable 权限约束,绕过 disable 权限补校验
            ProjectTo = null,
            SearchFilter = (query, keyword) => query.Where(m => EF.Functions.Like(m.Name, LikeEscape.ContainsPattern(keyword), @"\")),
            ValidateAsync = (db, req, excludeId, ct) => LedgerCrud.CheckDuplicateAsync(
                db.DeviceModels,
                m => m.Name == req.Name && (excludeId == null || m.Id != excludeId),
                "型号名称已存在", ct),
// 2026-09-28 攻击面审查(B13):引用型外键存在性校验,提交不存在 id 不再落 FK 500(对齐 SensorEndpoints)
            FkValidateAsync = async (db, req, ct) =>
            {
                if (req.ClassId is int classId && !await db.DeviceClasses.AnyAsync(c => c.Id == classId, ct))
                {
                    return "设备类别不存在";
                }
                return null;
            },
            CreateEntity = (_, req) => new DeviceModel
            {
                Name = req.Name,
                Category = req.Category,
                ClassId = req.ClassId,
                SignalType = req.SignalType,
                Formula = req.Formula,
                RangeMax = req.RangeMax,
                RangeMin = req.RangeMin,
                ParamValue = req.ParamValue,
                DataUnit = req.DataUnit,
                Supplier = req.Supplier,
                SortOrder = req.SortOrder,
                Memo = req.Memo,
            },
            ApplyEntity = (_, entity, req) =>
            {
                entity.Name = req.Name;
                entity.Category = req.Category;
                entity.ClassId = req.ClassId;
                entity.SignalType = req.SignalType;
                entity.Formula = req.Formula;
                entity.RangeMax = req.RangeMax;
                entity.RangeMin = req.RangeMin;
                entity.ParamValue = req.ParamValue;
                entity.DataUnit = req.DataUnit;
                entity.Supplier = req.Supplier;
                entity.SortOrder = req.SortOrder;
                entity.Memo = req.Memo;
            },
            DeleteGuardAsync = async (db, id, ct) =>
                await db.Sensors.AnyAsync(s => s.ModelId == id, ct)
                || await db.ControlDevices.AnyAsync(c => c.ModelId == id, ct)
                || await db.CommDevices.AnyAsync(c => c.ModelId == id, ct)
                || await db.Dvrs.AnyAsync(d => d.ModelId == id, ct)
                || await db.Cameras.AnyAsync(c => c.ModelId == id, ct)
                    ? "该型号已被设备使用,不允许删除"
                    : null,
            Describe = m => m.Name,
        });

        MapList(mapped);
        MapItems(mapped);
        return mapped;
    }

    /// <summary>分页清单(带 DeviceCategory 枚举过滤——骨架统一参数不含枚举,故保留手写)。</summary>
    private static void MapList(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/device-models", async (
            XsBigDataDbContext db, CancellationToken ct,
            int page = 1, int pageSize = QueryLimits.PageSizeSmall, string? keyword = null, DeviceCategory? category = null) =>
        {
            Paging.Clamp(ref page, ref pageSize);
            var query = db.DeviceModels.AsNoTracking();
            if (!string.IsNullOrWhiteSpace(keyword))
            {
                query = query.Where(m => EF.Functions.Like(m.Name, LikeEscape.ContainsPattern(keyword), @"\"));
            }

            if (category.HasValue)
            {
                query = query.Where(m => m.Category == category.Value);
            }

            var total = await query.CountAsync(ct);
            var items = await query
                .OrderBy(m => m.SortOrder).ThenByDescending(m => m.Id)
                .Skip((page - 1) * pageSize).Take(pageSize)
                .Select(m => new ModelRow(
                    m.Id, m.Name, m.Category, m.ClassId, m.Class != null ? m.Class.Name : null,
                    m.SignalType, m.Formula, m.RangeMax, m.RangeMin, m.ParamValue, m.DataUnit,
                    m.Supplier, m.State, m.SortOrder, m.Memo))
                .ToListAsync(ct);

            return Results.Ok(ApiResponse<PagedResult<ModelRow>>.Ok(new PagedResult<ModelRow>(items, total)));
        }).RequirePermission(AppPermissions.DeviceModelList)
        .ProducesEnvelope<PagedResult<ModelRow>>();
    }

    /// <summary>下拉项(按用途过滤,启用);供各设备页选择型号,非敏感数据仅要求登录。</summary>
    private static void MapItems(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/device-models/items", async (
            XsBigDataDbContext db, CancellationToken ct, DeviceCategory? category = null) =>
        {
            var query = db.DeviceModels.AsNoTracking().Where(m => m.State);
            if (category.HasValue)
            {
                query = query.Where(m => m.Category == category.Value);
            }

            var items = await query
                .OrderBy(m => m.SortOrder).ThenBy(m => m.Id)
                .Select(m => new DeviceModelItemRow(m.Id, m.Name))
                .ToListAsync(ct);
            return Results.Ok(ApiResponse<IReadOnlyList<DeviceModelItemRow>>.Ok(items));
        }).RequirePermission(AppPermissions.DeviceModelList)
        .ProducesEnvelope<IReadOnlyList<DeviceModelItemRow>>();
    }

    /// <summary>设备型号下拉项(GET /api/device-models/items)。</summary>
    public sealed record DeviceModelItemRow(int Id, string Name);

    public sealed record ModelRow(
        int Id, string Name, DeviceCategory Category, int? ClassId, string? ClassName,
        string? SignalType, string? Formula, double? RangeMax, double? RangeMin,
        double? ParamValue, string? DataUnit, string? Supplier, bool State,
        int SortOrder, string? Memo);

    public sealed record ModelSaveRequest(
        [Required] string Name = null!,
        DeviceCategory Category = DeviceCategory.Sensor,
        int? ClassId = null,
        string? SignalType = null,
        string? Formula = null,
        double? RangeMax = null,
        double? RangeMin = null,
        double? ParamValue = null,
        string? DataUnit = null,
        string? Supplier = null,
        int SortOrder = 0,
        string? Memo = null);
}
