using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using XsBigData.Api.Features.Alerts;
using XsBigData.Api.Features.Archives;
using XsBigData.Api.Features.Audit;
using XsBigData.Api.Features.Auth;
using XsBigData.Api.Features.Census;
using XsBigData.Api.Features.DeviceInfo;
using XsBigData.Api.Features.DeviceScreen;
using XsBigData.Api.Features.Devices;
using XsBigData.Api.Features.EtlGovernance;
using XsBigData.Api.Features.IndustryScreen;
using XsBigData.Api.Features.Menus;
using XsBigData.Api.Features.Portal;
using XsBigData.Api.Features.Power;
using XsBigData.Api.Features.Roles;
using XsBigData.Api.Features.Settings;
using XsBigData.Api.Features.Statistics;
using XsBigData.Api.Features.Users;
using XsBigData.Api.Features.Weather;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Bootstrap;

/// <summary>
/// 端点映射清单(审查修复 2026-10-07 Q-7 自 Program.cs 抽离;纯搬移,挂载顺序未动)。
/// 注意:注册顺序即同形态路由的匹配优先序,后续新增端点一律追加在 MapHub 之前、
/// 保持"业务端点 → SignalR"的收尾次序;/api 404 兜底与静态资产/SPA fallback 仍在
/// Program.cs(必须晚于启动期种子注册,语义见该文件)。
/// </summary>
public static class EndpointMapping
{
    public static WebApplication MapAllEndpoints(this WebApplication app)
    {
        if (app.Environment.IsDevelopment())
        {
            // 特性利用审查 H-1:此前 AddOpenApi 未注册时这里恒 404;文档生成已在服务侧按 Development 注册
            app.MapOpenApi().AllowAnonymous();
        }

        // 审查 N-15+X-11:/api/health 真实化——探数据库连通性,Unhealthy 回 503(默认状态码映射);
        // 响应套统一信封(success/message/data),前端 http 层不再把健康检查当"操作失败";
        // Healthy 时 message 沿用旧 "ok" 口径,LB/探针只看状态码不受信封影响。
        // 安全审查 S1/S3(2026-09-12):端点显式 AllowAnonymous(兜底策略要求匿名端点显式声明);
        // checks 明细(内部依赖状态)仅回给已认证请求,匿名只回 status,不向未认证者暴露内部拓扑
        app.MapHealthChecks("/api/health", new HealthCheckOptions
        {
            ResponseWriter = async (ctx, report) =>
            {
                // 两分支匿名类型形状不同,按 object 装箱(未认证分支省略 checks)
                object data = ctx.User.Identity?.IsAuthenticated == true
                    ? new
                    {
                        status = report.Status == HealthStatus.Healthy ? "ok" : report.Status.ToString(),
                        checks = report.Entries.Select(e => new
                        {
                            name = e.Key,
                            status = e.Value.Status.ToString().ToLowerInvariant(),
                            description = e.Value.Description,
                        }),
                    }
                    : new
                    {
                        status = report.Status == HealthStatus.Healthy ? "ok" : report.Status.ToString(),
                    };
                await ctx.Response.WriteAsJsonAsync(new
                {
                    success = report.Status == HealthStatus.Healthy,
                    message = report.Status == HealthStatus.Healthy ? "ok" : report.Status.ToString(),
                    data,
                });
            },
        }).AllowAnonymous();
        app.MapAuthEndpoints();
        app.MapUserEndpoints();
        app.MapRoleEndpoints();
        app.MapMenuEndpoints();
        app.MapAuditEndpoints();
        app.MapBaseEndpoints();
        app.MapPlotEndpoints();
        app.MapDeviceClassEndpoints();
        app.MapDeviceModelEndpoints();
        app.MapSensorEndpoints();
        app.MapControlDeviceEndpoints();
        app.MapCommEndpoints();
        app.MapDvrEndpoints();
        app.MapCameraEndpoints();
        app.MapSensorReadingEndpoints();
        app.MapAlertEventEndpoints();
        app.MapSettingEndpoints();
        app.MapMachineryEndpoints();
        app.MapWeatherEndpoints();
        app.MapPortalEndpoints();
        app.MapPortalAuthEndpoints();
        app.MapPortalSupplyEndpoints();
        app.MapPortalAttachmentEndpoints();
        app.MapPortalProjectEndpoints();
        app.MapPortalMessageEndpoints();
        app.MapPortalAdminEndpoints();
        app.MapPortalAdminProjectEndpoints();
        app.MapPortalAdminMessageEndpoints();
        app.MapNonglianwangEndpoints();
        app.MapPowerEndpoints();
        app.MapCensusEntityEndpoints();
        app.MapCensusSurveyEndpoints();
        app.MapCensusCatalogEndpoints();
        app.MapStatisticsEndpoints();
        app.MapDeviceScreenEndpoints();
        IndustryScreenEndpoints.Initialize(app.Environment); // 农田图目录定位(内容根/farmland-images,运维可替换)
        app.MapIndustryScreenEndpoints();
        // 审查 M-2 拆分:传感器历史曲线与阀门控制(查询/下发)自 IndustryScreenEndpoints 归位
        app.MapSensorHistoryEndpoints();
        app.MapValveControlEndpoints();
        app.MapEtlGovernanceEndpoints();
        app.MapPartitionRequestEndpoints();
        app.MapQuarantineEndpoints();
        app.MapDataQualityEndpoints();
        app.MapHub<AlertHub>("/alert-hub").RequireAuthorization(AppPermissions.AlertEventList);

        return app;
    }
}
