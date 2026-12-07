using System.Data.Common;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Domain.System;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 数据库准备任务：迁移、创建附属设施并幂等播种菜单树、超管角色和 admin 账号。
/// admin 密码初始化二选一:配置了 XsBigData:BootstrapAdminPassword(自动化部署/CI)直接固定;
/// 未配置则建成"无密码"账号,由操作者首次打开管理端在设置页自行设定(AuthEndpoints Setup)。
/// </summary>
public sealed class DbSeeder
{
    /// <summary>本轮声明式种子触达的菜单 id(判定陈旧菜单用;启动期单线程,静态字段安全)。</summary>
    // 审查 N-24(2026-09-09):静态字段转实例字段(注册为 DI 单例)——"启动期单线程"前提不再依赖静态状态
    private HashSet<int> seededMenuIds = [];

    /// <summary>种子过程事务级 advisory lock 键(审查 L-10;与告警评估/阀门控制的锁类错位)。</summary>
    private const int SeedAdvisoryLockClass = 7_813_443;

    private const int SeedAdvisoryLockKey = 1;

    // 安全审查 H-1(2026-10-07):已随公开仓库泄露的示例/测试 bootstrap 口令——
    // 字面量拒绝清单与同族前缀(模板示例值与测试夹具值同根,前缀按大小写不敏感整族拒绝),
    // 判定逻辑收敛在 EnsureNotSamplePassword 一处
    private static readonly string[] PublishedSamplePasswords =
    [
        "Harvest#Example2026", // appsettings.Production.json.example 旧模板示例值
        "Harvest#Xishan2026",  // 集成测试夹具(ServerFixture.AdminPassword)旧值
    ];

    private const string PublishedSamplePasswordPrefix = "harvest#";

    /// <param name="applyMigrations">
    /// 非生产环境可用 false 跳过 EF 迁移。生产 API 仅校验，由独立准备任务调用本方法。
    /// </param>
    /// <param name="cancellationToken">
    /// 审查修复 2026-10-07 Q-9:启动期一次性链路补取消——调用点(Program.cs)传
    /// ApplicationStopping,关停打断迁移/种子时不再带着已取消的意志继续跑完剩余 DDL/写入。
    /// 主干传通(迁移、DDL、事务、本方法体内的 EF 异步调用与两个小种子助手);逐行 upsert 的
    /// EnsureMenuAsync/SeedButtonAsync 单条耗时极短,不逐调用传通以控制改动面。
    /// </param>
    public async Task SeedAsync(IServiceProvider services, bool applyMigrations = true, CancellationToken cancellationToken = default)
    {
        var db = services.GetRequiredService<XsBigDataDbContext>();
        // 并发启动迁移竞态修复(2026-10-07 CI 实证):多测试 fixture/多实例同时启动时,并发的
        // MigrateAsync 互撞 42P07(同表重复建)与 23505(migrations_history 重复主键)。原有的事务级
        // 锁(见下方 seedTx 段)只护种子事务,迁移与 throttle 幂等 DDL 都在锁外——竞态窗口正在此处。
        // 会话级 advisory lock 提前到方法最前,串行化"迁移 + 幂等 DDL + 种子"整段;同键同会话
        // 重入无害(PG 按计数递增),连接归还池断开时锁自动释放兜底,生产多实例同启同样受护
        await using var startupGate =
            await SeedStartupGate.AcquireAsync(db, SeedAdvisoryLockClass, SeedAdvisoryLockKey, cancellationToken);
        if (applyMigrations)
        {
            await db.Database.MigrateAsync(cancellationToken);
        }

        // S-11:登录失败限流的 PG 共享计数表(幂等建表;列全 timestamptz + UTC,语义见 LoginAttemptGuard)。
        // 附属设施不走 EF 模型/迁移——照 LegacyMirrorEnsure 先例,原生 SQL 幂等 DDL 在此一并完成
        await db.Database.ExecuteSqlAsync($"""
            CREATE TABLE IF NOT EXISTS auth_login_throttle (
                throttle_key   text PRIMARY KEY,
                window_start   timestamptz NOT NULL,
                failure_count  int NOT NULL,
                locked_until   timestamptz
            )
            """, cancellationToken);
        await db.Database.ExecuteSqlAsync($"""
            CREATE TABLE IF NOT EXISTS partition_maintenance_requests (
                table_name      text NOT NULL,
                month           date NOT NULL,
                next_attempt_at timestamptz NOT NULL DEFAULT now(),
                completed_at    timestamptz,
                PRIMARY KEY (table_name, month)
            )
            """, cancellationToken);

        // ===== 菜单声明式重建(对齐老版五大板块三级结构;方案 §八-3:菜单随版本种子化,不做运行时菜单页)=====
        // 审查 XS-NET-01:不再清空 menus/role_menus——全量重建会让普通角色的授权在每次重启后永久丢失。
        // 改为按稳定键(ParentId+Name / ParentId+Perms)upsert:既有菜单 id 保持稳定,角色授权原样保留;
        // 代码中已移除的菜单在种子尾部按"本轮未被任何声明触达"判定为陈旧,自底向上连引用一并清理。
        // 整个菜单重建 + 角色授权包在同一事务:任一步失败整体回滚,不会留下半建状态。
        // (方法级 await using:异常时 dispose 即回滚;正常路径在 admin 种子完成后显式 Commit)
        seededMenuIds = new HashSet<int>();
        await using var seedTx = await db.Database.BeginTransactionAsync(cancellationToken);
        // 审查 L-10:事务级 advisory lock 串行化多实例并发的启动种子——菜单/角色的"先查后插"
        // 竞态在锁内消失,锁随事务提交/回滚自动释放;菜单自然键另有数据库唯一索引兜底
        // (类键 7_813_443 与告警评估 7_813_442、阀门控制 7_813_441 错位,互不冲突)
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock({SeedAdvisoryLockClass}, {SeedAdvisoryLockKey})", cancellationToken);

        // ---- ① 控制台(工作台:数据总览+产业三图+园区介绍/公告+实时监控) ----
        var consoleDir = await EnsureMenuAsync(db, null, "控制台", path: "/console", icon: "Odometer", order: 1, type: MenuType.Directory);
        var workbenchPage = await EnsureMenuAsync(db, consoleDir.Id, "工作台", path: "workbench",
            component: "dashboard/workbench/index", order: 1, type: MenuType.Page, visible: true);
        // 安全审查 L-1:workbench:view 是死菜单权限(不在 AppPermissions.All、无端点消费、前端
        // PERMS 无此键),授予它不产生任何效果;移除种子后由陈旧菜单清理自动下线存量按钮

        // ---- ② 农业资源数字化管理中心 ----
        var nyzyDir = await EnsureMenuAsync(db, null, "农业资源数字化管理中心", path: "/nyzy", icon: "DocumentCopy", order: 2, type: MenuType.Directory);

        // ②-1 系统管理(用户/角色/日志/设置/贴图标定)
        var sysDir2 = await EnsureMenuAsync(db, nyzyDir.Id, "系统管理", path: "system", icon: "Setting", order: 1, type: MenuType.Directory);
        var userPage = await EnsureMenuAsync(db, sysDir2.Id, "用户管理", path: "user", component: "system/user/index", order: 1);
        var rolePage = await EnsureMenuAsync(db, sysDir2.Id, "角色管理", path: "role", component: "system/role/index", order: 2);
        var auditPage = await EnsureMenuAsync(db, sysDir2.Id, "审计日志", path: "audit", component: "system/audit/index", order: 3);
        var settingPage = await EnsureMenuAsync(db, sysDir2.Id, "系统设置", path: "setting", component: "system/setting/index", order: 4);
        var calibratePage = await EnsureMenuAsync(db, sysDir2.Id, "贴图标定", path: "farmland-calibrate", component: "system/farmland-calibrate/index", order: 5);

        // ②-2 资源管理(普查域:经营主体/品种/地理/产业面积统计)
        var resDir = await EnsureMenuAsync(db, nyzyDir.Id, "资源管理", path: "resource", icon: "Files", order: 2, type: MenuType.Directory);
        var censusEntityPage = await EnsureMenuAsync(db, resDir.Id, "经营主体信息", path: "entity", component: "census/entity/index", order: 1);
        var censusVarietyPage = await EnsureMenuAsync(db, resDir.Id, "品种管理", path: "variety", component: "census/variety/index", order: 2);
        var censusGeoPage = await EnsureMenuAsync(db, resDir.Id, "地理信息", path: "geography", component: "census/geography/index", order: 3);
        var censusStatPage = await EnsureMenuAsync(db, resDir.Id, "产业面积表", path: "stats", component: "census/stats/index", order: 4);

        // ②-3 基础档案(基地/地块;对应老"基础数据"子集)
        var baseDir2 = await EnsureMenuAsync(db, nyzyDir.Id, "基础档案", path: "archive", icon: "OfficeBuilding", order: 3, type: MenuType.Directory);
        var basePage = await EnsureMenuAsync(db, baseDir2.Id, "基地管理", path: "base", component: "archive/base/index", order: 1);
        var plotPage = await EnsureMenuAsync(db, baseDir2.Id, "地块管理", path: "plot", component: "archive/plot/index", order: 2);

        // ②-4 门户管理(P3/P4,前后台一体过闸:注册/发布/申报功能与对应处理页同批交付,方案 §三-2)
        var portalDir = await EnsureMenuAsync(db, nyzyDir.Id, "门户管理", path: "portal", icon: "User", order: 4, type: MenuType.Directory);
        var portalUserAuditPage = await EnsureMenuAsync(db, portalDir.Id, "门户账号审核", path: "user-audit", component: "portal/userAudit/index", order: 1);
        var portalSupplyAuditPage = await EnsureMenuAsync(db, portalDir.Id, "供需信息审核", path: "supply-audit", component: "portal/supplyAudit/index", order: 2);
        var portalApplyAuditPage = await EnsureMenuAsync(db, portalDir.Id, "项目申报审核", path: "apply-audit", component: "portal/applyAudit/index", order: 3);
        var portalPublicityPage = await EnsureMenuAsync(db, portalDir.Id, "项目公示管理", path: "publicity", component: "portal/publicityManage/index", order: 4);
        var portalAcceptancePage = await EnsureMenuAsync(db, portalDir.Id, "项目验收录入", path: "acceptance", component: "portal/acceptanceManage/index", order: 5);
        var portalMessagePage = await EnsureMenuAsync(db, portalDir.Id, "留言处理", path: "messages", component: "portal/messageManage/index", order: 6);

        // ---- ③ 农情环境监控管理系统 ----
        var envDir = await EnsureMenuAsync(db, null, "农情环境监控管理系统", path: "/env", icon: "Cloudy", order: 3, type: MenuType.Directory);

        // ③-1 监控中心(Phase B-2:视频+实时读数+历史曲线+阀门控制组合页)
        var monitorPage = await EnsureMenuAsync(db, envDir.Id, "监控中心", path: "monitor",
            component: "monitor/index", order: 1, type: MenuType.Page, visible: true);

        // ③-2 设备管理(七类台账 + 告警)
        var devDir = await EnsureMenuAsync(db, envDir.Id, "设备管理", path: "device", icon: "Cpu", order: 2, type: MenuType.Directory);
        var classPage = await EnsureMenuAsync(db, devDir.Id, "设备类别", path: "device-class", component: "device/deviceClass/index", order: 1);
        var modelPage = await EnsureMenuAsync(db, devDir.Id, "设备型号", path: "device-model", component: "device/deviceModel/index", order: 2);
        var sensorPage = await EnsureMenuAsync(db, devDir.Id, "传感器设备", path: "sensor", component: "device/sensor/index", order: 3);
        var controllerPage = await EnsureMenuAsync(db, devDir.Id, "控制器设备", path: "controller", component: "device/controller/index", order: 4);
        var commPage = await EnsureMenuAsync(db, devDir.Id, "通讯设备", path: "comm", component: "device/comm/index", order: 5);
        var dvrPage = await EnsureMenuAsync(db, devDir.Id, "硬盘录像机", path: "dvr", component: "device/dvr/index", order: 6);
        var cameraPage = await EnsureMenuAsync(db, devDir.Id, "摄像机设备", path: "camera", component: "device/camera/index", order: 7);
        var alertPage = await EnsureMenuAsync(db, devDir.Id, "告警记录", path: "alert-event", component: "device/alertEvent/index", order: 8);

        // ---- ④ 数据治理(新系统特有:同步运维/隔离/质量;依赖 legacy_mirror) ----
        var etlDir = await EnsureMenuAsync(db, null, "数据治理", path: "/etl", icon: "DataLine", order: 4, type: MenuType.Directory);
        var syncStatusPage = await EnsureMenuAsync(db, etlDir.Id, "同步运维", path: "sync-status", component: "etl/syncStatus/index", order: 1);
        var quarantinePage = await EnsureMenuAsync(db, etlDir.Id, "隔离数据", path: "quarantine", component: "etl/quarantine/index", order: 2);
        var dataQualityPage = await EnsureMenuAsync(db, etlDir.Id, "数据质量", path: "data-quality", component: "etl/dataQuality/index", order: 3);

        // ---- ⑤ 数据大屏(展示域;大屏走前端静态路由,此目录仅作 screen:view 权限挂载点,不渲染侧栏) ----
        var screenDir = await EnsureMenuAsync(db, null, "数据大屏", path: "/screen", icon: "Monitor",
            order: 14, type: MenuType.Directory, visible: false);
        // 安全审查 L-1(2026-09-10):screen:view 已注册策略并被 4 条大屏路由 meta.permission 强制,
        // 却从未播种 F 型按钮——非 admin 永远无法经角色管理获得,想给'大屏值班账号'授权只能给 admin
        //(反向放大权限面)。此处补播种,与 AppPermissions.Single 事实源对齐
        await SeedButtonAsync(db, screenDir, "screen", "查看", "view");

        // ---- F 型按钮权限 ----
        await SeedButtonAsync(db, portalUserAuditPage, "portalUser", "审核", "audit");
        await SeedButtonAsync(db, portalSupplyAuditPage, "portalSupply", "审核", "audit");
        await SeedButtonAsync(db, portalApplyAuditPage, "portalApply", "审核", "audit");
        await SeedButtonAsync(db, portalPublicityPage, "portalPublicity", "管理", "manage");
        await SeedButtonAsync(db, portalAcceptancePage, "portalAcceptance", "管理", "manage");
        await SeedButtonAsync(db, portalMessagePage, "portalMessage", "管理", "manage");
        await SeedButtonAsync(db, userPage, "user", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete", "重置密码", "resetPwd", "分配角色", "assignRole");
        await SeedButtonAsync(db, rolePage, "role", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete", "授权", "auth");
        await SeedButtonAsync(db, auditPage, "audit", "查询", "list");
        await SeedButtonAsync(db, settingPage, "systemSetting", "维护", "manage");

        await SeedButtonAsync(db, basePage, "base", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete");
        await SeedButtonAsync(db, plotPage, "plot", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete");
        await SeedButtonAsync(db, classPage, "deviceClass", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete");
        await SeedButtonAsync(db, modelPage, "deviceModel", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete");
        await SeedButtonAsync(db, sensorPage, "sensor", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete", "启用", "enable", "禁用", "disable");
        await SeedButtonAsync(db, controllerPage, "controller", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete", "启用", "enable", "禁用", "disable", "远程控制", "control");
        await SeedButtonAsync(db, commPage, "comm", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete", "启用", "enable", "禁用", "disable");
        await SeedButtonAsync(db, dvrPage, "dvr", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete", "启用", "enable", "禁用", "disable");
        await SeedButtonAsync(db, cameraPage, "camera", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete", "启用", "enable", "禁用", "disable");
        await SeedButtonAsync(db, alertPage, "alertEvent", "查询", "list", "手动评估", "evaluate");

        await SeedButtonAsync(db, censusEntityPage, "censusEntity", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete");
        await SeedButtonAsync(db, censusStatPage, "censusSurvey", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete");
        await SeedButtonAsync(db, censusGeoPage, "censusCatalog", "查询", "list", "新增", "add", "编辑", "edit", "删除", "delete");

        await SeedButtonAsync(db, syncStatusPage, "etlGovernance", "查询", "list");
        await SeedButtonAsync(db, quarantinePage, "quarantine", "查询", "list", "处置", "handle");
        await SeedButtonAsync(db, dataQualityPage, "dataQuality", "查询", "list");

        // 安全审查 L-1:monitor:view 是死菜单权限(同 workbench:view),移除;监控中心页改挂
        // sensorReading:list/add——监控中心的实时读数/录入走 /api/sensor-readings,端点强制
        // sensorReading:* 策略,此前同样无种子,非 admin 打开监控中心只会全 403
        await SeedButtonAsync(db, monitorPage, "sensorReading", "查询", "list", "录入", "add");

        // 农田底图投影范围(产业子页农田图层,farmland-config 实时读库改后即生效):
        // 各产业沿用老 9927 GroundOverlay 实测角点 [swLng,swLat,neLng,neLat],仅键缺失时插入;
        // 花卉/水产/种业/茶果在老版 zy 页共用同一角点(园区相邻,差异只在贴图)。
        var farmlandBounds = new Dictionary<string, string>
        {
            ["粮油"] = "[120.467737,31.62949,120.501082,31.667914]",
            ["蔬菜"] = "[120.450737,31.62649,120.515082,31.665914]",
            ["茶果"] = "[120.467737,31.62949,120.501082,31.667914]",
            ["花卉"] = "[120.467737,31.62949,120.501082,31.667914]",
            ["水产"] = "[120.467737,31.62949,120.501082,31.667914]",
            ["种业"] = "[120.467737,31.62949,120.501082,31.667914]",
            ["中药"] = "[120.467737,31.62949,120.501082,31.667914]",
        };
        foreach (var (industryName, boundsValue) in farmlandBounds)
        {
            var boundsKey = $"farmland.{industryName}.bounds";
            if (!await db.SystemSettings.AnyAsync(s => s.Key == boundsKey, cancellationToken))
            {
                db.SystemSettings.Add(new SystemSetting
                {
                    Key = boundsKey,
                    Value = boundsValue,
                    Memo = $"{industryName}产业农田底图投影范围(老 9927 实测角点)",
                });
            }
        }

        await db.SaveChangesAsync(cancellationToken);

        // 农联网平台默认配置(设备信息大屏第三方代理;密码 DataProtection 加密):
        // 老版域名 ai.junnongwulian.com 已失效,地址/账号/密码均可在系统设置维护,换新地址即时生效。
        // 审查 H-1:平台账号口令不再硬编码进源码——配置优先(XsBigData:Nonglianwang:Username/Password,
        // user-secrets/环境变量),未配置时不播种(与 ResolveBootstrapPassword 同口径)
        var config = services.GetRequiredService<IConfiguration>();
        const string nlUrlKey = "external.nonglianwang.url";
        if (!await db.SystemSettings.AnyAsync(s => s.Key == nlUrlKey, cancellationToken))
        {
            db.SystemSettings.Add(new SystemSetting
            {
                Key = nlUrlKey,
                Value = "https://ai.junnongwulian.com:8075",
                Memo = "农联网平台地址(设备信息大屏)",
            });
            await db.SaveChangesAsync(cancellationToken);
        }

        var nlUsername = config["XsBigData:Nonglianwang:Username"];
        const string nlUsernameKey = "external.nonglianwang.username";
        if (!string.IsNullOrWhiteSpace(nlUsername)
            && !await db.SystemSettings.AnyAsync(s => s.Key == nlUsernameKey, cancellationToken))
        {
            db.SystemSettings.Add(new SystemSetting
            {
                Key = nlUsernameKey,
                Value = nlUsername,
                Memo = "农联网平台账号(设备信息大屏,配置注入)",
            });
            await db.SaveChangesAsync(cancellationToken);
        }

        var nlPassword = config["XsBigData:Nonglianwang:Password"];
        const string nlPasswordKey = "external.nonglianwang.password";
        if (!string.IsNullOrWhiteSpace(nlPassword)
            && !await db.SystemSettings.AnyAsync(s => s.Key == nlPasswordKey, cancellationToken))
        {
            var protector = services.GetRequiredService<IDataProtectionProvider>();
            db.SystemSettings.Add(new SystemSetting
            {
                Key = nlPasswordKey,
                Value = protector.CreateProtector("XsBigData:NonglianwangCredential").Protect(nlPassword),
                Memo = "农联网平台密码(加密存储,配置注入)",
            });
            await db.SaveChangesAsync(cancellationToken);
        }

        // 基地产业归属(产业子页按基地过滤节点/摄像机打点:老版各产业页即只显示对应基地的设备)。
        // 存储沿老库迁移口径存中文名(如"粮油",见 Migrator 同步的 bases.industry);一园多产业用逗号分隔
        // (老版中药页 companyId=26 即古来承山堂,与茶果同园,见 zy 页 bannerImgMap)。仅空值时补,不覆盖运维维护值。
        var baseIndustryByName = new Dictionary<string, string>
        {
            ["水稻园"] = "粮油",
            ["智慧恬园"] = "蔬菜",
            ["古来承山堂"] = "茶果,中药",
            ["仙鹤花卉"] = "花卉",
            ["中水东泽"] = "水产",
            ["东郁园林"] = "种业",
        };
        var basesWithoutIndustry = await db.Bases.Where(b => b.Industry == null).ToListAsync(cancellationToken);
        foreach (var baseRow in basesWithoutIndustry)
        {
            if (baseIndustryByName.TryGetValue(baseRow.Name, out var industryCode))
            {
                baseRow.Industry = industryCode;
            }
        }

        if (basesWithoutIndustry.Count > 0)
        {
            await db.SaveChangesAsync(cancellationToken);
        }

        // legacy_mirror.quarantine_readings 处置状态列兜底(表由 Migrator 建;缺表时跳过不阻塞启动)
        if (await LegacyMirrorEnsure.EnsureQuarantineStatusColumnsAsync(db) is { } skipReason)
        {
            services.GetRequiredService<ILoggerFactory>().CreateLogger("DbSeeder")
                .LogWarning("隔离数据治理跳过补列:{Reason}", skipReason);
        }
        else
        {
            // D-1:表存在时校验实际列与期望清单一致,漂移即抛异常终止启动(差异明细见 Critical 日志)
            await LegacyMirrorEnsure.VerifyQuarantineSchemaAsync(db,
                services.GetRequiredService<ILoggerFactory>().CreateLogger("DbSeeder"));
        }

        // 超管角色:勾全树;admin 挂之。DataScopeAll=true 即全域数据开关
        var role = await db.Roles.FirstOrDefaultAsync(r => r.Name == "超级管理员", cancellationToken);
        if (role is null)
        {
            role = new Role { Name = "超级管理员", Remark = "内置角色:拥有全部菜单与权限", DataScopeAll = true, CreateTime = Infrastructure.BeijingClock.Now };
            db.Roles.Add(role);
            await db.SaveChangesAsync(cancellationToken);
        }
        else if (!role.DataScopeAll)
        {
            // 存量库升级:超管角色幂等补全域数据开关
            role.DataScopeAll = true;
            await db.SaveChangesAsync(cancellationToken);
        }

        var allMenuIds = await db.Menus.Select(m => m.Id).ToListAsync(cancellationToken);
        var granted = await db.RoleMenus.Where(rm => rm.RoleId == role.Id).Select(rm => rm.MenuId).ToListAsync(cancellationToken);
        var missing = allMenuIds.Except(granted)
            .Select(menuId => new RoleMenu { RoleId = role.Id, MenuId = menuId })
            .ToList();
        if (missing.Count > 0)
        {
            db.RoleMenus.AddRange(missing);
            await db.SaveChangesAsync(cancellationToken);
        }

        // 安全审查 H-7(2026-09-10):bootstrap 密码读取提到创建分支外——
        // 除"新建 admin 时直接固定密码"外,还要覆盖"存量无密码 admin + 本轮补配密码"的幂等补设,
        // 给已部署环境一条"配置注入即完成首设"的出路(而不必手工进设置页)
        var bootstrapPassword = services.GetRequiredService<IConfiguration>()["XsBigData:BootstrapAdminPassword"];
        // 2026-09-28 攻击面审查 B4:照抄模板占位符等于把 admin 密码设为公开仓库里可见的提示文本;
        // 此前仅模板注释警示,漏改即静默落库——这里 fail-fast 把配置错误挡在启动期。
        // 安全审查 H-1(2026-10-07):拦截面自 REPLACE_ME 占位符扩为"已公开示例口令"整体防呆
        //(模板示例值/测试夹具值及同族前缀),判定收敛在 EnsureNotSamplePassword 一处
        EnsureNotSamplePassword(bootstrapPassword);

        // bootstrap 密码不满足口令强度策略仅告警不 fail-fast:升级场景 fail-fast 会钉死自动部署,
        // 弱口令风险由告警提示操作者尽快经自助改密更换(密码本体照常落库可用)
        if (!string.IsNullOrWhiteSpace(bootstrapPassword) && !PasswordPolicy.IsValid(bootstrapPassword))
        {
            services.GetRequiredService<ILoggerFactory>().CreateLogger("DbSeeder").LogWarning(
                "XsBigData:BootstrapAdminPassword 不满足口令强度策略(15 位四类字符、仅 ASCII 可见字符),"
                + "已照常初始化,请尽快经自助改密更换强口令");
        }

        var admin = await db.Users.FirstOrDefaultAsync(u => u.Username == "admin", cancellationToken);
        if (admin is null)
        {
            admin = new User
            {
                Username = "admin",
                // 配置了固定密码(自动化部署/CI)直接哈希落库;未配置则建成"无密码"账号,
                // 由操作者首次打开管理端在设置页自行设定——不再生成随机密码打印日志
                //(教训见交接文档:打印过一次即无记录,密码只能重置)
                PasswordHash = string.IsNullOrWhiteSpace(bootstrapPassword)
                    ? null
                    : PasswordHasher.Hash(bootstrapPassword),
                DisplayName = "系统管理员",
                CreateTime = Infrastructure.BeijingClock.Now,
            };
            admin.UserRoles.Add(new UserRole { RoleId = role.Id });
            db.Users.Add(admin);
            await db.SaveChangesAsync(cancellationToken);
            var seederLog = services.GetRequiredService<ILoggerFactory>().CreateLogger("DbSeeder");
            if (admin.PasswordHash is null)
            {
                seederLog.LogWarning("admin 尚未设置密码:请打开管理端首页,按引导完成首次密码设置");
            }
            else
            {
                seederLog.LogInformation("已用配置 XsBigData:BootstrapAdminPassword 初始化 admin 密码");
            }
        }
        else if (admin.PasswordHash is null && !string.IsNullOrWhiteSpace(bootstrapPassword))
        {
            // H-7:存量"无密码 admin"次轮启动时已补配 bootstrap 密码 → 幂等完成首设。
            // 密码为 null 期间该账号无法登录(无会话可吊销),无需轮换安全戳
            admin.PasswordHash = PasswordHasher.Hash(bootstrapPassword);
            await db.SaveChangesAsync(cancellationToken);
            services.GetRequiredService<ILoggerFactory>().CreateLogger("DbSeeder")
                .LogInformation("检测到存量无密码 admin,已用配置 XsBigData:BootstrapAdminPassword 完成首设");
        }

        // H-7 收口:生产环境不允许存在"无密码 admin"——匿名 /api/auth/setup 先到先得等于开放接管
        //(内网横向可达即 CRITICAL)。Development 保留先到先得工作流(仅告警),生产必须显式注入
        // bootstrap 密码,或先在受控环境完成首设(完成后 PasswordHash 非空,本检查自然放行)
        if (admin.PasswordHash is null
            && !services.GetRequiredService<IHostEnvironment>().IsDevelopment())
        {
            throw new InvalidOperationException(
                "XsBigData:BootstrapAdminPassword 未配置且 admin 尚未完成首次密码设置:"
                + "生产环境下匿名 /api/auth/setup 先到先得等于开放接管。"
                + "请以环境变量 XsBigData__BootstrapAdminPassword(或 appsettings.Production.json)注入强密码后重启,"
                + "或先在受控环境完成首设再放开生产访问。");
        }

        // 审查 XS-NET-01 收尾:清理本轮声明未触达的陈旧菜单(代码中已移除的页面/按钮),
        // 自底向上删(子先于父,满足 menu→menu 的 Restrict FK),role_menus 引用一并清理;
        // 既有普通角色的授权只受"对应菜单确已从代码移除"影响,不再被全量清空。
        var staleIds = (await db.Menus.AsNoTracking().Select(m => m.Id).ToListAsync(cancellationToken))
            .Except(seededMenuIds)
            .ToHashSet();
        while (staleIds.Count > 0)
        {
            var nodes = await db.Menus.AsNoTracking()
                .Where(m => staleIds.Contains(m.Id))
                .Select(m => new { m.Id, m.ParentId })
                .ToListAsync(cancellationToken);
            var staleParents = nodes.Where(n => n.ParentId != null && staleIds.Contains(n.ParentId.Value))
                .Select(n => n.ParentId!.Value)
                .ToHashSet();
            var leaves = nodes.Where(n => !staleParents.Contains(n.Id)).Select(n => n.Id).ToList();
            if (leaves.Count == 0)
            {
                break; // 防御:异常引用环时不死循环(遗留下一轮启动处理)
            }

            await db.RoleMenus.Where(rm => leaves.Contains(rm.MenuId)).ExecuteDeleteAsync(cancellationToken);
            await db.Menus.Where(m => leaves.Contains(m.Id)).ExecuteDeleteAsync(cancellationToken);
            foreach (var id in leaves)
            {
                staleIds.Remove(id);
            }
        }

        await seedTx.CommitAsync(cancellationToken);

        // 门户栏目种子(P1):资讯/政策两频道幂等 upsert;文章/用户数据由 Migrator 从老库 ws_* 一次性导入,不在启动期播种
        await SeedPortalAsync(db, cancellationToken);
        // 产业字典默认值种子(审查 2026-09-08 A-12:原在读取路径落库,并发首击双插主键冲突,移到启动期幂等完成)
        await SeedIndustryDictionaryAsync(db, cancellationToken);
    }

    /// <summary>
    /// bootstrap 口令防呆(安全审查 H-1,2026-10-07):拒绝一切"已随公开仓库泄露"的示例口令——
    /// REPLACE_ME 占位符、模板示例值(Harvest#Example2026)、测试夹具值(Harvest#Xishan2026)
    /// 及大小写变体的 harvest# 前缀同族口令。仓库公开在 GitHub,运维照抄模板/测试值漏改时,
    /// 该值会静默落库为 admin 密码:这里启动即失败,不留"漏改即生效"的口子。
    /// internal 供测试直读断言(同 AltchaGuard 先例,InternalsVisibleTo 已授予测试工程)。
    /// </summary>
    internal static void EnsureNotSamplePassword(string? bootstrapPassword)
    {
        if (bootstrapPassword is null)
        {
            return; // 未配置走"无密码 admin + 首设"工作流,生产另有 H-7 fail-fast 兜底
        }

        var isPublishedSample = bootstrapPassword.Contains("REPLACE_ME", StringComparison.Ordinal)
            || PublishedSamplePasswords.Any(p => p == bootstrapPassword) // string == 即序数比较
            || bootstrapPassword.StartsWith(PublishedSamplePasswordPrefix, StringComparison.OrdinalIgnoreCase);
        if (!isPublishedSample)
        {
            return;
        }

        throw new InvalidOperationException(
            "XsBigData:BootstrapAdminPassword 是模板/测试的示例口令(REPLACE_ME 占位符或 harvest# 前缀家族,"
            + "如 Harvest#Example2026/Harvest#Xishan2026):示例口令已随公开仓库泄露,禁止照抄,"
            + "照抄等于把 admin 密码设为公开可见的字符串,请整串替换为自拟强密码后重启。");
    }

    /// <summary>产业字典默认值种子(幂等;已有配置不覆盖,管理员后续改 system_settings 即可)。</summary>
    private async Task SeedIndustryDictionaryAsync(XsBigDataDbContext db, CancellationToken cancellationToken)
    {
        if (!await db.SystemSettings.AnyAsync(s => s.Key == Features.Statistics.IndustryDictionary.SettingKey, cancellationToken))
        {
            db.SystemSettings.Add(new SystemSetting
            {
                Key = Features.Statistics.IndustryDictionary.SettingKey,
                Value = Features.Statistics.IndustryDictionary.Format(Features.Statistics.IndustryDictionary.DefaultNames),
                UpdateTime = Infrastructure.BeijingClock.Now,
            });
            await db.SaveChangesAsync(cancellationToken);
        }
    }

    /// <summary>门户栏目种子(按 slug 唯一键 upsert;栏目树一处来源,方案 §五-A)。</summary>
    private async Task SeedPortalAsync(XsBigDataDbContext db, CancellationToken cancellationToken)
    {
        PortalCategory[] channels = [
            new() { Name = "资讯动态", Slug = "news", SortOrder = 1 },
            new() { Name = "政策服务", Slug = "policy", SortOrder = 2 },
        ];
        foreach (var channel in channels)
        {
            var existing = await db.PortalCategories.FirstOrDefaultAsync(c => c.Slug == channel.Slug, cancellationToken);
            if (existing is null)
            {
                db.PortalCategories.Add(channel);
            }
            else
            {
                existing.Name = channel.Name;
                existing.SortOrder = channel.SortOrder;
                existing.Visible = true;
            }
        }
        await db.SaveChangesAsync(cancellationToken);
    }

    /// <summary>
    /// 按父级+名称幂等确保一个目录/页面菜单节点(审查 XS-NET-01:改为 upsert——
    /// 既有节点按代码声明同步可变字段,menu id 保持稳定,role_menus 授权不受重启影响)。
    /// </summary>
    private async Task<Menu> EnsureMenuAsync(
        XsBigDataDbContext db, int? parentId, string name,
        string? path = null, string? component = null, string? icon = null,
        int order = 0, MenuType type = MenuType.Page, bool visible = true)
    {
        var menu = await db.Menus.FirstOrDefaultAsync(m => m.ParentId == parentId && m.Name == name);
        if (menu is null)
        {
            menu = new Menu
            {
                ParentId = parentId, Name = name, Path = path, Component = component,
                Icon = icon, MenuType = type, OrderBit = order, Visible = visible, CreateTime = Infrastructure.BeijingClock.Now,
            };
            db.Menus.Add(menu);
            await db.SaveChangesAsync();
        }
        else
        {
            // 声明式:代码是唯一事实源,漂移字段以代码为准(含 State 复位,等价旧"全量重建"语义)
            menu.Path = path;
            menu.Component = component;
            menu.Icon = icon;
            menu.MenuType = type;
            menu.OrderBit = order;
            menu.Visible = visible;
            menu.State = true;
            await db.SaveChangesAsync();
        }

        seededMenuIds.Add(menu.Id);
        return menu;
    }

    /// <summary>
    /// 为一个页面批量幂等播种 F 型按钮节点(参数两两成对:名称/动作码;审查 XS-NET-01:按
    /// Perms upsert,既有节点收编到当前声明页下并同步名称/排序,角色授权不受重启影响)。
    /// </summary>
    private async Task SeedButtonAsync(XsBigDataDbContext db, Menu page, string module, params string[] nameActionPairs)
    {
        for (var i = 0; i < nameActionPairs.Length; i += 2)
        {
            var name = nameActionPairs[i];
            var action = nameActionPairs[i + 1];
            var perms = $"{module}:{action}";
            // perms 全局唯一(ix_menus_perms),必须按 perms 全局定位:若按 ParentId+Perms 查,
            // 存量库残留旧布局下的同 perms 按钮会漏判,插入即撞唯一约束导致启动崩溃;
            // 命中后收编(re-parent)到当前声明页下,menu id 不变,role_menus 授权随 id 保留。
            var menu = await db.Menus.FirstOrDefaultAsync(m => m.Perms == perms);
            if (menu is null)
            {
                menu = new Menu
                {
                    ParentId = page.Id, Name = name, MenuType = MenuType.Button,
                    Perms = perms, OrderBit = i / 2 + 1, CreateTime = Infrastructure.BeijingClock.Now,
                };
                db.Menus.Add(menu);
                await db.SaveChangesAsync();
            }
            else if (menu.ParentId != page.Id || menu.Name != name || menu.OrderBit != i / 2 + 1
                     || menu.MenuType != MenuType.Button || !menu.State || !menu.Visible)
            {
                menu.ParentId = page.Id;
                menu.Name = name;
                menu.OrderBit = i / 2 + 1;
                menu.MenuType = MenuType.Button;
                menu.State = true;
                menu.Visible = true;
                await db.SaveChangesAsync();
            }

            seededMenuIds.Add(menu.Id);
        }
    }

    /// <summary>
    /// 启动种子全段(迁移 + 幂等 DDL + 种子)的会话级 advisory lock 闸:Acquire 打开连接并持锁,
    /// Dispose 解锁并归还连接(EF 不会关闭非自己打开的连接)。锁键沿用种子事务级锁同键——
    /// 同一会话重入按计数递减,事务锁随 seedTx 提交释放自己那层,会话锁存活到本闸 Dispose。
    /// </summary>
    private sealed class SeedStartupGate : IAsyncDisposable
    {
        private readonly DbConnection connection;
        private readonly string unlockSql;

        private SeedStartupGate(DbConnection connection, string unlockSql)
        {
            this.connection = connection;
            this.unlockSql = unlockSql;
        }

        public static async Task<SeedStartupGate> AcquireAsync(
            XsBigDataDbContext db, int lockClass, int lockKey, CancellationToken cancellationToken)
        {
            var connection = db.Database.GetDbConnection();
            await connection.OpenAsync(cancellationToken);
            try
            {
                await using (var cmd = connection.CreateCommand())
                {
                    cmd.CommandText = $"SELECT pg_advisory_lock({lockClass}, {lockKey})";
                    await cmd.ExecuteNonQueryAsync(cancellationToken);
                }
                return new SeedStartupGate(connection, $"SELECT pg_advisory_unlock({lockClass}, {lockKey})");
            }
            catch
            {
                // 持锁失败必须把已打开的连接还回去,不给调用方留半开状态
                await connection.CloseAsync();
                throw;
            }
        }

        public async ValueTask DisposeAsync()
        {
            try
            {
                await using var cmd = connection.CreateCommand();
                cmd.CommandText = unlockSql;
                // 解锁不走业务取消令牌:请求关停打断种子时也要把锁还回去
                //(即便这里失手,连接归还池断开时 PG 亦会自动释放会话锁,双保险)
                await cmd.ExecuteNonQueryAsync(CancellationToken.None);
            }
            finally
            {
                await connection.CloseAsync();
            }
        }
    }
}
