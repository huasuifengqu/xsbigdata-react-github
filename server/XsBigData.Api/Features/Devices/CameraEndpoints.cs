using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Features.Devices;

/// <summary>摄像机台账(M-2:标准 CRUD 由 LedgerCrud 泛型骨架注册,本文件只剩 DTO 与差异声明)。挂地块 + 挂 DVR;无唯一性约束与删除守卫。</summary>
public static class CameraEndpoints
{
    public static IEndpointRouteBuilder MapCameraEndpoints(this IEndpointRouteBuilder app)
    {
        return app.MapLedgerCrud(new LedgerSpec<Camera, CameraRow, CameraSaveRequest>
        {
            RoutePrefix = "/api/cameras",
            Tag = "摄像机",
            AuditLabel = "摄像机",
            EntityNoun = "摄像机",
            PermissionPrefix = "camera",
            DisablePermission = AppPermissions.CameraDisable,
            ProjectTo = c => new CameraRow(
                c.Id, c.Name, c.ModelId, c.Model!.Name, c.DvrId, c.Dvr != null ? c.Dvr.Name : null,
                c.ChannelNo, c.VideoUrl, c.PlotId, c.Plot != null ? c.Plot.Name : null,
                c.Plot != null ? c.Plot.Base!.Name : null,
                c.DeviceNumber, c.State, c.SortOrder, c.Memo, c.CreateTime),
            SearchFilter = (query, keyword) =>
                query.Where(c => EF.Functions.Like(c.Name, LikeEscape.ContainsPattern(keyword), @"\")
                    || EF.Functions.Like(c.DeviceNumber, LikeEscape.ContainsPattern(keyword), @"\")),
            ScopeFilter = (query, plotId) => query.Where(c => c.PlotId == plotId),
            // 按基地数据范围:摄像机 → 录像机 → 基地(直连 IPC/未挂录像机 = 无归属,任何过滤下不可见)
            BasePath = c => (int?)c.Dvr!.BaseId,
            ResolveBaseAsync = async (db, entity, ct) => entity.DvrId is int dvrId
                ? await db.Dvrs.Where(d => d.Id == dvrId).Select(d => (int?)d.BaseId).FirstOrDefaultAsync(ct)
                : null,
            CreateEntity = (_, req) => new Camera
            {
                Name = req.Name,
                ModelId = req.ModelId,
                DvrId = req.DvrId,
                ChannelNo = req.ChannelNo,
                VideoUrl = req.VideoUrl,
                PlotId = req.PlotId,
                DeviceNumber = req.DeviceNumber,
                SortOrder = req.SortOrder,
                Memo = req.Memo,
            },
            ApplyEntity = (_, entity, req) =>
            {
                entity.Name = req.Name;
                entity.ModelId = req.ModelId;
                entity.DvrId = req.DvrId;
                entity.ChannelNo = req.ChannelNo;
                entity.VideoUrl = req.VideoUrl;
                entity.PlotId = req.PlotId;
                entity.DeviceNumber = req.DeviceNumber;
                entity.SortOrder = req.SortOrder;
                entity.Memo = req.Memo;
            },
            Describe = c => c.Name,
            // 安全审查 L-7(2026-09-10):拉流地址 scheme 白名单(rtsp/rtsps/http/https/ws/wss)
            ValidateAsync = (_, req, _, _) =>
                Task.FromResult<string?>(Infrastructure.DeviceStreamUrl.Validate(req.VideoUrl)),
// 2026-09-28 攻击面审查(B13):引用型外键存在性校验,提交不存在 id 不再落 FK 500(对齐 SensorEndpoints)
            FkValidateAsync = async (db, req, ct) =>
            {
                if (!await db.DeviceModels.AnyAsync(m => m.Id == req.ModelId, ct))
                {
                    return "设备型号不存在";
                }
                if (req.DvrId is int dvrId && !await db.Dvrs.AnyAsync(d => d.Id == dvrId, ct))
                {
                    return "录像机不存在";
                }
                if (req.PlotId is int plotId && !await db.Plots.AnyAsync(p => p.Id == plotId, ct))
                {
                    return "地块不存在";
                }
                return null;
            },
        });
    }

    public sealed record CameraRow(
        int Id, string Name, int ModelId, string ModelName, int? DvrId, string? DvrName,
        int? ChannelNo, string? VideoUrl, int? PlotId, string? PlotName, string? BaseName,
        string? DeviceNumber, bool State, int SortOrder, string? Memo, DateTime CreateTime);

    public sealed record CameraSaveRequest(
        [Required] string Name = null!,
        [Range(1, int.MaxValue)] int ModelId = 0,
        int? DvrId = null,
        int? ChannelNo = null,
        string? VideoUrl = null,
        int? PlotId = null,
        string? DeviceNumber = null,
        int SortOrder = 0,
        string? Memo = null);
}
