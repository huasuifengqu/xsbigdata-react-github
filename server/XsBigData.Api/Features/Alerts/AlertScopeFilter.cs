using System.Linq.Expressions;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Alerts;

/// <summary>
/// 告警事件归属链过滤谓词的唯一构造点(清单/标读/未读数/产业大屏报警月统计共用,消除口径漂移)。
/// 按 TargetType join 设备链到基地:传感器/控制器沿通讯节点,摄像机沿录像机;
/// 无归属链的目标保持全域——ETL 同步管道告警 TargetId 恒为 0,第三方农机(AgriMachine)无本地实体,
/// 它们不属于任何基地,对所有用户可见(改造计划的既定口径)。
/// </summary>
public static class AlertScopeFilter
{
    /// <summary>过滤谓词;null = 当前范围不需过滤(全域且未选基地)。</summary>
    public static Expression<Func<AlertEvent, bool>>? Build(XsBigDataDbContext db, DataScope scope)
    {
        if (scope.ScopeAll && scope.CurrentBaseId is null)
        {
            return null;
        }

        if (scope.CurrentBaseId is { } current)
        {
            return e =>
                e.TargetType == AlertTargetType.Sync
                || e.TargetType == AlertTargetType.AgriMachine
                || (e.TargetType == AlertTargetType.Sensor
                    && db.Sensors.Any(s => s.Id == e.TargetId && s.CommDevice!.BaseId == current))
                || (e.TargetType == AlertTargetType.Controller
                    && db.ControlDevices.Any(c => c.Id == e.TargetId && c.CommDevice!.BaseId == current))
                || (e.TargetType == AlertTargetType.Camera
                    && db.Cameras.Any(cam => cam.Id == e.TargetId && cam.Dvr!.BaseId == current));
        }

        var allowed = scope.AllowedBaseIds.OrderBy(x => x).ToList();
        return e =>
            e.TargetType == AlertTargetType.Sync
            || e.TargetType == AlertTargetType.AgriMachine
            || (e.TargetType == AlertTargetType.Sensor
                && db.Sensors.Any(s => s.Id == e.TargetId && allowed.Contains(s.CommDevice!.BaseId)))
            || (e.TargetType == AlertTargetType.Controller
                && db.ControlDevices.Any(c => c.Id == e.TargetId && allowed.Contains(c.CommDevice!.BaseId)))
            || (e.TargetType == AlertTargetType.Camera
                && db.Cameras.Any(cam => cam.Id == e.TargetId && allowed.Contains(cam.Dvr!.BaseId)));
    }
}
