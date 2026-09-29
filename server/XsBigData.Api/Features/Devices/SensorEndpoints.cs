using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Features.Devices;

/// <summary>传感器台账(M-2:标准 CRUD 由 LedgerCrud 泛型骨架注册,本文件只剩 DTO 与差异声明)。编号全域唯一;运行态字段只读。</summary>
public static class SensorEndpoints
{
    public static IEndpointRouteBuilder MapSensorEndpoints(this IEndpointRouteBuilder app)
    {
        return app.MapLedgerCrud(new LedgerSpec<Sensor, SensorRow, SensorSaveRequest>
        {
            RoutePrefix = "/api/sensors",
            Tag = "传感器",
            AuditLabel = "传感器",
            EntityNoun = "传感器",
            PermissionPrefix = "sensor",
            DisablePermission = AppPermissions.SensorDisable,
            ProjectTo = s => new SensorRow(
                s.Id, s.Code, s.Name, s.ModelId, s.Model!.Name,
                s.CommDeviceId, s.CommDevice != null ? s.CommDevice.Name : null, s.PortNum, s.CorrectValue,
                s.PlotId, s.Plot != null ? s.Plot.Name : null, s.Plot != null ? s.Plot.Base!.Name : null,
                s.UpLimit, s.DownLimit,
                s.Model.DataUnit != null ? s.Model.DataUnit : s.Model.Class!.DataUnit,
                s.Model.RangeMin, s.Model.RangeMax,
                s.AlertEnabled, s.OnlineState, s.State, s.SortOrder, s.Memo, s.CreateTime),
            SearchFilter = (query, keyword) =>
                query.Where(s => EF.Functions.Like(s.Name, LikeEscape.ContainsPattern(keyword), @"\")
                    || EF.Functions.Like(s.Code, LikeEscape.ContainsPattern(keyword), @"\")),
            ScopeFilter = (query, plotId) => query.Where(s => s.PlotId == plotId),
            // 按基地数据范围:传感器 → 通讯设备 → 基地(直连/未挂通讯设备 = 无归属,任何过滤下不可见)
            BasePath = s => (int?)s.CommDevice!.BaseId,
            ResolveBaseAsync = async (db, entity, ct) => entity.CommDeviceId is int commId
                ? await db.CommDevices.Where(c => c.Id == commId).Select(c => (int?)c.BaseId).FirstOrDefaultAsync(ct)
                : null,
            // 查重 + 阈值交叉校验(上/下限都填了才检查;否则告警评估语义错乱)
            ValidateAsync = async (db, req, excludeId, ct) =>
            {
                var dup = await LedgerCrud.CheckDuplicateAsync(
                    db.Sensors,
                    s => s.Code == req.Code && (excludeId == null || s.Id != excludeId),
                    "设备编号已存在", ct);
                if (dup is not null) return dup;
                if (req.UpLimit.HasValue && req.DownLimit.HasValue && req.UpLimit.Value < req.DownLimit.Value)
                {
                    return "上限不能小于下限";
                }
                return null;
            },
            CreateEntity = (_, req) => new Sensor
            {
                Code = req.Code,
                Name = req.Name,
                ModelId = req.ModelId,
                CommDeviceId = req.CommDeviceId,
                PortNum = req.PortNum,
                CorrectValue = req.CorrectValue,
                PlotId = req.PlotId,
                UpLimit = req.UpLimit,
                DownLimit = req.DownLimit,
                AlertEnabled = req.AlertEnabled,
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
                entity.CorrectValue = req.CorrectValue;
                entity.PlotId = req.PlotId;
                entity.UpLimit = req.UpLimit;
                entity.DownLimit = req.DownLimit;
                entity.AlertEnabled = req.AlertEnabled;
                entity.SortOrder = req.SortOrder;
                entity.Memo = req.Memo;
            },
            // 外键存在性(模型必填;通讯节点/地块可选),传不存在 id 直接落库会 FK 500
            FkValidateAsync = async (db, req, ct) =>
            {
                if (!await db.DeviceModels.AnyAsync(m => m.Id == req.ModelId, ct))
                {
                    return "设备型号不存在";
                }
                if (req.CommDeviceId is int cd && !await db.CommDevices.AnyAsync(c => c.Id == cd, ct))
                {
                    return "通讯设备不存在";
                }
                if (req.PlotId is int pl && !await db.Plots.AnyAsync(p => p.Id == pl, ct))
                {
                    return "地块不存在";
                }
                return null;
            },
            // B-3:sensor_readings 外键为 ON DELETE RESTRICT(20260828020503 迁移),直接删除有读数的
            // 传感器会抛 DbUpdateException 变 500——此处前置守卫转为业务提示;顺带回传影响条数
            DeleteGuardAsync = async (db, id, ct) => await db.SensorReadings.CountAsync(r => r.SensorId == id, ct) is { } readings && readings > 0
                ? $"该传感器存在 {readings} 条历史读数,不允许删除;如需停用请使用禁用功能"
                : null,
            Describe = s => $"{s.Name}({s.Code})",
        });
    }

    public sealed record SensorRow(
        int Id, string Code, string Name, int ModelId, string ModelName,
        int? CommDeviceId, string? CommDeviceName, int? PortNum, double? CorrectValue,
        int? PlotId, string? PlotName, string? BaseName, double? UpLimit, double? DownLimit,
        string? DataUnit, double? RangeMin, double? RangeMax,
        bool AlertEnabled, DeviceOnlineState OnlineState, bool State, int SortOrder, string? Memo, DateTime CreateTime);

    public sealed record SensorSaveRequest(
        [Required] string Code = null!,
        [Required] string Name = null!,
        [Range(1, int.MaxValue)] int ModelId = 0,
        int? CommDeviceId = null,
        int? PortNum = null,
        double? CorrectValue = null,
        int? PlotId = null,
        double? UpLimit = null,
        double? DownLimit = null,
        bool AlertEnabled = true,
        int SortOrder = 0,
        string? Memo = null);
}
