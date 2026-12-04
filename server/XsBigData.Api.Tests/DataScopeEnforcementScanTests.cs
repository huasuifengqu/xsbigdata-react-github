using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Infrastructure;
using Xunit;
using Xunit.Abstractions;

namespace XsBigData.Api.Tests;

/// <summary>
/// 审查修复 2026-10-07 A-1:数据范围过滤的架构级兜底扫描。
/// 授权面有 EndpointAuthorizationScanTests(默认拒绝)元数据扫描,数据范围面此前没有对应物——
/// 新增端点漏挂 DataScope.ToPredicate / AlertScopeFilter 不会亮红灯。机制:消费带基地归属实体
/// (传感器/控制器沿通讯节点、摄像机沿录像机、地块/基地本体、告警事件沿目标归属链)的端点
/// 统一挂 DataScopeEnforcedMarker(LedgerCrud 骨架一处 + 手写端点逐个),本扫描三重断言:
///   ① 注册表快照内每个端点必真实存在且持标记(防既有接线被重构静默拆掉 / 路由改名漂移);
///   ② 持标记端点必在注册表内(防"挂标记却忘接线"的伪装,双向钉死防标记面漂移);
///   ③ 范围敏感路由族(五类台账/地块/基地/流水/双大屏/告警)下所有端点必持标记,
///      不持者必须在显式豁免清单内且附原因——这些家族新增端点即红,强迫接线或显式豁免。
/// 与 EndpointAuthorizationScanTests 同款运行方式:依赖本机可达的 PostgreSQL(Program 启动期
/// 执行迁移与种子);无库环境空过不误报(CI 由 Testcontainers 路径兜住)。
/// </summary>
public class DataScopeEnforcementScanTests(ITestOutputHelper output)
{
    /// <summary>
    /// 数据范围注册表快照:(方法, 路由模板, 接线说明)。路由为 RawText 去首尾斜杠的归一化形态,
    /// 与实际端点逐条比对。新增数据范围端点的动作序列:查询链挂谓词 → 端点链 .WithDataScopeEnforced()
    /// → 本清单补条目(③/② 会让漏步红)。骨架(LedgerCrud)五类台账 25 端点由组级一处挂接覆盖。
    /// </summary>
    private static readonly (string Method, string Route, string Why)[] ScopedEndpoints =
    [
        // ---- 五类设备台账(LedgerCrud 泛型骨架,BasePath 归属:传感器/控制器沿通讯节点,摄像机沿录像机) ----
        ("GET", "api/sensors", "传感器台账清单,BasePath 骨架挂接"),
        ("POST", "api/sensors", "传感器新增,写目标越权兜底"),
        ("PUT", "api/sensors/{id:int}", "传感器编辑,范围谓词进查询"),
        ("PUT", "api/sensors/{id:int}/state", "传感器启停,范围谓词进查询"),
        ("DELETE", "api/sensors/{id:int}", "传感器删除,范围谓词进查询"),
        ("GET", "api/controllers", "控制器台账清单"),
        ("POST", "api/controllers", "控制器新增,写目标越权兜底"),
        ("PUT", "api/controllers/{id:int}", "控制器编辑,范围谓词进查询"),
        ("PUT", "api/controllers/{id:int}/state", "控制器启停,范围谓词进查询"),
        ("DELETE", "api/controllers/{id:int}", "控制器删除,范围谓词进查询"),
        ("GET", "api/comms", "通讯设备台账清单"),
        ("POST", "api/comms", "通讯设备新增,写目标越权兜底"),
        ("PUT", "api/comms/{id:int}", "通讯设备编辑,范围谓词进查询"),
        ("PUT", "api/comms/{id:int}/state", "通讯设备启停,范围谓词进查询"),
        ("DELETE", "api/comms/{id:int}", "通讯设备删除,范围谓词进查询"),
        ("GET", "api/dvrs", "录像机台账清单"),
        ("POST", "api/dvrs", "录像机新增,写目标越权兜底"),
        ("PUT", "api/dvrs/{id:int}", "录像机编辑,范围谓词进查询"),
        ("PUT", "api/dvrs/{id:int}/state", "录像机启停,范围谓词进查询"),
        ("DELETE", "api/dvrs/{id:int}", "录像机删除,范围谓词进查询"),
        ("GET", "api/cameras", "摄像机台账清单"),
        ("POST", "api/cameras", "摄像机新增,写目标越权兜底"),
        ("PUT", "api/cameras/{id:int}", "摄像机编辑,范围谓词进查询"),
        ("PUT", "api/cameras/{id:int}/state", "摄像机启停,范围谓词进查询"),
        ("DELETE", "api/cameras/{id:int}", "摄像机删除,范围谓词进查询"),
        // ---- 台账下拉项与传感器流水(手写,按传感器/节点→基地归属链过滤) ----
        ("GET", "api/comms/items", "通讯设备下拉项,按基地数据范围过滤"),
        ("GET", "api/dvrs/items", "录像机下拉项(摄像机表单消费),按基地数据范围过滤"),
        ("GET", "api/sensor-readings", "传感器流水查询,范围外传感器与不存在同形 404"),
        ("POST", "api/sensor-readings", "传感器流水写入,范围外传感器并入不存在或已禁用拒绝"),
        // ---- 地块/基地档案(基地即范围本体;地块直接挂基地;写操作 CanWrite/ScopeAll 兜底) ----
        ("GET", "api/plots", "地块清单,按基地数据范围过滤"),
        ("GET", "api/plots/items", "地块下拉项,按基地数据范围过滤"),
        ("POST", "api/plots", "地块新增,CanWrite 目标越权 404"),
        ("PUT", "api/plots/{id:int}", "地块编辑,范围谓词进查询 + CanWrite 迁移校验"),
        ("PUT", "api/plots/{id:int}/state", "地块启停,范围谓词进查询"),
        ("DELETE", "api/plots/{id:int}", "地块删除,范围谓词进查询"),
        ("GET", "api/bases", "基地清单,非全域仅见关联集"),
        ("GET", "api/bases/items", "基地下拉项,非全域仅见关联集"),
        ("POST", "api/bases", "基地新增,非全域直接拒绝(基地为全局档案)"),
        ("PUT", "api/bases/{id:int}", "基地编辑,LoadInScopeAsync 范围谓词"),
        ("PUT", "api/bases/{id:int}/state", "基地启停,LoadInScopeAsync 范围谓词"),
        ("DELETE", "api/bases/{id:int}", "基地删除,LoadInScopeAsync 范围谓词"),
        // ---- 设备大屏(五端点全走 SensorScopePredicateAsync 传感器→通讯节点→基地链) ----
        ("GET", "api/device-screen/overview", "设备大屏首屏聚合,传感器范围谓词"),
        ("GET", "api/device-screen/devices", "设备大屏清单+最新读数,传感器范围谓词"),
        ("GET", "api/device-screen/readings", "历史曲线,范围外传感器与不存在同形拒绝"),
        ("GET", "api/device-screen/monthly-statistics", "月统计,聚合收窄到范围内传感器"),
        ("GET", "api/device-screen/device/{id}", "设备详情,范围外与不存在同形"),
        // ---- 产业大屏(传感器/控制器/摄像机归属链 + 告警归属链;variety-occupation 有意豁免) ----
        ("GET", "api/industry-screen/device-status", "设备状态统计,传感器/控制器范围谓词"),
        ("GET", "api/industry-screen/alarm-monthly", "报警月统计,AlertScopeFilter 归属链"),
        ("GET", "api/industry-screen/environment", "环境实时数据,传感器范围谓词(缓存键含范围摘要)"),
        ("GET", "api/industry-screen/soil-monthly", "水土月统计,传感器范围谓词(缓存键含范围摘要)"),
        ("GET", "api/industry-screen/control-devices", "远程控制只读清单,控制器范围谓词"),
        ("GET", "api/industry-screen/map-points", "地图打点,传感器/控制器/摄像机三链范围谓词"),
        ("GET", "api/industry-screen/map-nodes", "物联节点打点,通讯设备范围谓词"),
        ("GET", "api/industry-screen/valve/{deviceId:int}", "阀门查询,控制器范围谓词"),
        ("GET", "api/industry-screen/valve/{deviceId:int}/commands", "单阀命令历史,控制器范围谓词"),
        ("POST", "api/industry-screen/valve-command", "阀门命令下发,控制器范围兜底"),
        ("POST", "api/industry-screen/valve-command/{commandId:long}/adjudicate", "待核对裁定,控制器范围兜底"),
        ("GET", "api/industry-screen/sensor-history", "历史曲线,传感器范围谓词"),
        // ---- 告警事件(AlertScopeFilter:目标沿传感器/控制器/摄像机归属链到基地) ----
        ("GET", "api/alert-events", "告警事件清单,AlertScopeFilter 过滤"),
        ("POST", "api/alert-events/read", "标读(单页/批量/全部),可见集内限定"),
        ("GET", "api/alert-events/unread-count", "未读数,AlertScopeFilter 过滤"),
    ];

    /// <summary>
    /// 范围敏感路由族:前缀匹配(全等或前缀+"/"),族内端点一律要求持标记或入显式豁免清单。
    /// 这些是消费带基地归属实体的完整家族——家族内新增端点漏挂过滤谓词时,断言③直接红灯。
    /// </summary>
    private static readonly (string Prefix, string Why)[] ScopedFamilies =
    [
        ("api/sensors", "传感器台账(骨架五端点)"),
        ("api/controllers", "控制器台账(骨架五端点)"),
        ("api/comms", "通讯设备台账(骨架五端点 + 下拉项)"),
        ("api/dvrs", "录像机台账(骨架五端点 + 下拉项)"),
        ("api/cameras", "摄像机台账(骨架五端点)"),
        ("api/sensor-readings", "传感器流水(查询/写入)"),
        ("api/plots", "地块档案(直接挂基地)"),
        ("api/bases", "基地档案(范围本体)"),
        ("api/device-screen", "设备大屏(传感器归属链)"),
        ("api/industry-screen", "产业大屏(传感器/控制器/摄像机/告警归属链)"),
        ("api/alert-events", "告警事件(目标归属链)"),
    ];

    /// <summary>
    /// 路由族内不挂数据范围标记的显式豁免(方法, 路由, 原因)。
    /// 原因必须写清"为什么不消费基地归属数据/为何有意不过滤",评审可见;条目失效(端点没了)也会红。
    /// </summary>
    private static readonly (string Method, string Route, string Why)[] FamilyExemptions =
    [
        ("GET", "api/industry-screen/variety-occupation",
            "品种占比按产业参数过滤,结果不随用户数据范围变化,全局共享缓存(设计既定,见端点注释)"),
        ("GET", "api/industry-screen/farmland-config", "农田底图标定配置(settings 键),不消费基地归属实体"),
        ("PUT", "api/industry-screen/farmland-config", "同上:标定写入,仅系统设置权限,不涉数据范围"),
        ("GET", "api/industry-screen/farmland-image/{industry}", "农田底图静态文件,不消费基地归属实体"),
        ("GET", "api/industry-screen/farmland-blocks/{industry}", "田块边界静态 GeoJSON,不消费基地归属实体"),
        ("POST", "api/alert-events/evaluate", "手动评估触发动作,不消费告警数据面(评估器按自身口径产出)"),
    ];

    [Fact]
    public async Task 数据范围注册表快照与路由族扫描_漏挂即红()
    {
        if (!await PostgresTestDatabase.EnsureAvailableAsync())
        {
            output.WriteLine("PostgreSQL 不可达,跳过数据范围标记扫描(无库环境)。");
            return;
        }

        await using var factory = new WebApplicationFactory<Program>();
        _ = factory.CreateClient(); // 触发 Host 构建
        var endpoints = factory.Services.GetRequiredService<EndpointDataSource>().Endpoints;

        // 实际端点归一化:(方法, 路由) → (是否持标记, DisplayName)。
        // 路由取 RawText 去首尾斜杠(MapGroup 拼接与直接全路径两种注册形态归一);
        // SignalR hub / 兜底端点无 HTTP 方法元数据,不参与扫描。
        var actual = new Dictionary<(string Method, string Route), (bool Marked, string Display)>();
        foreach (var endpoint in endpoints.OfType<RouteEndpoint>())
        {
            if (endpoint.Metadata.GetMetadata<IHttpMethodMetadata>() is not { } httpMeta)
            {
                continue;
            }

            var route = (endpoint.RoutePattern.RawText ?? string.Empty).Trim('/');
            var marked = endpoint.Metadata.GetMetadata<DataScopeEnforcedMarker>() is not null;
            foreach (var method in httpMeta.HttpMethods)
            {
                actual[(method, route)] = (marked, endpoint.DisplayName ?? string.Empty);
            }
        }

        var offenders = new List<string>();

        // 断言①:注册表内每个条目真实存在且持标记(防既有接线被重构静默拆掉/路由改名漂移)
        foreach (var (method, route, why) in ScopedEndpoints)
        {
            if (!actual.TryGetValue((method, route), out var found))
            {
                offenders.Add($"[注册表] {method} {route} 未找到对应端点(路由改名或被删?)—— {why}");
            }
            else if (!found.Marked)
            {
                offenders.Add($"[注册表] {method} {route} 未挂数据范围标记 —— {why}");
            }
        }

        // 断言②:持标记端点必在注册表内(防"挂标记却忘接线"的伪装,双向钉死)
        var registry = ScopedEndpoints.Select(e => (e.Method, e.Route)).ToHashSet();
        foreach (var ((method, route), (marked, display)) in actual)
        {
            if (marked && !registry.Contains((method, route)))
            {
                offenders.Add($"[标记面] {method} {route} 持有数据范围标记但不在注册表快照内({display})——请补快照条目或核实接线");
            }
        }

        // 断言③:范围敏感路由族内所有端点必持标记,不持者必须在显式豁免清单内——
        // 家族内新增端点漏挂(谓词与标记一起漏)时由此红灯,是"新增端点漏挂→测试红"的主防线
        foreach (var ((method, route), (marked, _)) in actual)
        {
            var family = ScopedFamilies.FirstOrDefault(f => route == f.Prefix || route.StartsWith(f.Prefix + '/'));
            if (family.Prefix is null || marked)
            {
                continue;
            }

            if (!FamilyExemptions.Any(e => e.Method == method && e.Route == route))
            {
                offenders.Add($"[路由族 {family.Prefix}] {method} {route} 消费基地归属数据但未挂数据范围标记"
                    + "——挂 .WithDataScopeEnforced() 并核实查询链范围谓词,或在 FamilyExemptions 补显式豁免(附原因)");
            }
        }

        // 断言③附:豁免条目必须仍对应真实端点(端点改名/删除后豁免失效即红,防清单腐化)
        foreach (var (method, route, why) in FamilyExemptions)
        {
            if (!actual.ContainsKey((method, route)))
            {
                offenders.Add($"[豁免清单] {method} {route} 未找到对应端点,豁免条目已失效 —— {why}");
            }
        }

        Assert.True(offenders.Count == 0,
            "数据范围接线扫描发现以下端点异常(漏挂标记/接线漂移/清单失真):\n" + string.Join("\n", offenders));
    }
}
