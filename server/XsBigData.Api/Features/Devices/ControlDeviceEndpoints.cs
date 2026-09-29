using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Features.Devices;

/// <summary>控制器台账(M-2:标准 CRUD 由 LedgerCrud 泛型骨架注册,本文件只剩 DTO 与差异声明)。编号全域唯一;OnOff/OnlineState 运行态只读。
/// B-3:无被引用子表(历史告警仅按 target_type/target_id 逻辑引用,保留追溯),故不设 DeleteGuardAsync。</summary>
public static class ControlDeviceEndpoints
{
    public static IEndpointRouteBuilder MapControlDeviceEndpoints(this IEndpointRouteBuilder app)
    {
        return app.MapLedgerCrud(new LedgerSpec<ControlDevice, ControllerRow, ControllerSaveRequest>
        {
            RoutePrefix = "/api/controllers",
            Tag = "控制器",
            AuditLabel = "控制器",
            EntityNoun = "控制器",
            PermissionPrefix = "controller",
            DisablePermission = AppPermissions.ControllerDisable,
            ProjectTo = c => new ControllerRow(
                c.Id, c.Code, c.Name, c.ModelId, c.Model!.Name,
                c.CommDeviceId, c.CommDevice != null ? c.CommDevice.Name : null, c.PortNum,
                c.TravelOperation, c.TravelTime, c.TraveCode,
                c.PlotId, c.Plot != null ? c.Plot.Name : null, c.Plot != null ? c.Plot.Base!.Name : null,
                c.OnOff, c.OnlineState, c.State, c.SortOrder, c.Memo, c.CreateTime),
            SearchFilter = (query, keyword) =>
                // 安全审查 S7:LIKE 通配符转义统一走 LikeEscape(下同)
                query.Where(c => EF.Functions.Like(c.Name, LikeEscape.ContainsPattern(keyword), @"\")
                    || EF.Functions.Like(c.Code, LikeEscape.ContainsPattern(keyword), @"\")),
            ScopeFilter = (query, plotId) => query.Where(c => c.PlotId == plotId),
            // 按基地数据范围:控制器 → 通讯设备 → 基地(直连/未挂通讯设备 = 无归属,任何过滤下不可见)
            BasePath = c => (int?)c.CommDevice!.BaseId,
            ResolveBaseAsync = async (db, entity, ct) => entity.CommDeviceId is int commId
                ? await db.CommDevices.Where(cd => cd.Id == commId).Select(cd => (int?)cd.BaseId).FirstOrDefaultAsync(ct)
                : null,
            ValidateAsync = (db, req, excludeId, ct) => LedgerCrud.CheckDuplicateAsync(
                db.ControlDevices,
                c => c.Code == req.Code && (excludeId == null || c.Id != excludeId),
                "设备编号已存在", ct),
// 2026-09-28 攻击面审查(B13):引用型外键存在性校验,提交不存在 id 不再落 FK 500(对齐 SensorEndpoints)
            FkValidateAsync = async (db, req, ct) =>
            {
                if (!await db.DeviceModels.AnyAsync(m => m.Id == req.ModelId, ct))
                {
                    return "设备型号不存在";
                }
                if (req.CommDeviceId is int commId && !await db.CommDevices.AnyAsync(c => c.Id == commId, ct))
                {
                    return "通讯设备不存在";
                }
                if (req.PlotId is int plotId && !await db.Plots.AnyAsync(p => p.Id == plotId, ct))
                {
                    return "地块不存在";
                }
                return null;
            },
            CreateEntity = (_, req) => new ControlDevice
            {
                Code = req.Code,
                Name = req.Name,
                ModelId = req.ModelId,
                CommDeviceId = req.CommDeviceId,
                PortNum = req.PortNum,
                TravelOperation = req.TravelOperation,
                TravelTime = req.TravelTime,
                TraveCode = req.TraveCode,
                PlotId = req.PlotId,
                SortOrder = req.SortOrder,
                Memo = req.Memo,
            },
            ApplyEntity = (_, entity, req) =>
            {
                entity.Code = req.Code;
                entity.Name = req.Name;
                entity.ModelId = req.ModelId;
                entity.CommDeviceId = req.CommDeviceId;
                entity.PortNum = req.PortNum;
                entity.TravelOperation = req.TravelOperation;
                entity.TravelTime = req.TravelTime;
                entity.TraveCode = req.TraveCode;
                entity.PlotId = req.PlotId;
                entity.SortOrder = req.SortOrder;
                entity.Memo = req.Memo;
            },
            Describe = c => $"{c.Name}({c.Code})",
        });
    }

    public sealed record ControllerRow(
        int Id, string Code, string Name, int ModelId, string ModelName,
        int? CommDeviceId, string? CommDeviceName, int? PortNum,
        string? TravelOperation, int? TravelTime, string? TraveCode,
        int? PlotId, string? PlotName, string? BaseName,
        bool OnOff, DeviceOnlineState OnlineState, bool State, int SortOrder, string? Memo, DateTime CreateTime);

    public sealed record ControllerSaveRequest(
        [Required] string Code = null!,
        [Required] string Name = null!,
        [Range(1, int.MaxValue)] int ModelId = 0,
        int? CommDeviceId = null,
        int? PortNum = null,
        string? TravelOperation = null,
        int? TravelTime = null,
        string? TraveCode = null,
        int? PlotId = null,
        int SortOrder = 0,
        string? Memo = null);
}
