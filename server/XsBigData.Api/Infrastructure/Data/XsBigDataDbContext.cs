using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Domain.Archive;
using XsBigData.Api.Domain.Audit;
using XsBigData.Api.Domain.Census;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Domain.System;

namespace XsBigData.Api.Infrastructure.Data;

/// <summary>
/// 应用主数据库上下文(xsbigdata 库)。命名经 UseSnakeCaseNamingConvention 全库 snake_case;
/// 传感器流水/告警事件走 PG 原生分区表(参考库 DotNet10/EFCore10-Npgsql.md §4),
/// 月分区的预建与归档由 PartitionMaintenanceService 巡检维护。
/// </summary>
public class XsBigDataDbContext(DbContextOptions<XsBigDataDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();

    public DbSet<Role> Roles => Set<Role>();

    public DbSet<UserRole> UserRoles => Set<UserRole>();

    public DbSet<UserBase> UserBases => Set<UserBase>();

    public DbSet<Menu> Menus => Set<Menu>();

    public DbSet<RoleMenu> RoleMenus => Set<RoleMenu>();

    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    public DbSet<IdempotencyRecord> IdempotencyRecords => Set<IdempotencyRecord>();

    public DbSet<Base> Bases => Set<Base>();

    public DbSet<Plot> Plots => Set<Plot>();

    public DbSet<DeviceClass> DeviceClasses => Set<DeviceClass>();

    public DbSet<DeviceModel> DeviceModels => Set<DeviceModel>();

    public DbSet<Sensor> Sensors => Set<Sensor>();

    public DbSet<ControlDevice> ControlDevices => Set<ControlDevice>();

    public DbSet<ControlLog> ControlLogs => Set<ControlLog>();

    public DbSet<CommDevice> CommDevices => Set<CommDevice>();

    public DbSet<Dvr> Dvrs => Set<Dvr>();

    public DbSet<Camera> Cameras => Set<Camera>();

    public DbSet<SensorReading> SensorReadings => Set<SensorReading>();

    public DbSet<AlertEvent> AlertEvents => Set<AlertEvent>();

    public DbSet<SystemSetting> SystemSettings => Set<SystemSetting>();

    public DbSet<CensusGeography> CensusGeographies => Set<CensusGeography>();

    public DbSet<CensusAnnualStat> CensusAnnualStats => Set<CensusAnnualStat>();

    public DbSet<CensusIndustrialArea> CensusIndustrialAreas => Set<CensusIndustrialArea>();

    public DbSet<CensusVarietySurvey> CensusVarietySurveys => Set<CensusVarietySurvey>();

    public DbSet<CensusPlantCategory> CensusPlantCategories => Set<CensusPlantCategory>();

    public DbSet<CensusPlantItem> CensusPlantItems => Set<CensusPlantItem>();

    public DbSet<CensusLandProportion> CensusLandProportions => Set<CensusLandProportion>();

    public DbSet<CensusOutputRanking> CensusOutputRankings => Set<CensusOutputRanking>();

    public DbSet<CensusEntity> CensusEntities => Set<CensusEntity>();

    public DbSet<PortalUser> PortalUsers => Set<PortalUser>();

    public DbSet<PortalCategory> PortalCategories => Set<PortalCategory>();

    public DbSet<PortalArticle> PortalArticles => Set<PortalArticle>();

    public DbSet<PortalSupplyDemand> PortalSupplyDemands => Set<PortalSupplyDemand>();

    public DbSet<PortalProjectPublicity> PortalProjectPublicities => Set<PortalProjectPublicity>();

    public DbSet<PortalProjectApply> PortalProjectApplies => Set<PortalProjectApply>();

    public DbSet<PortalProjectAcceptance> PortalProjectAcceptances => Set<PortalProjectAcceptance>();

    public DbSet<PortalMessage> PortalMessages => Set<PortalMessage>();

    public DbSet<PortalDocFile> PortalDocFiles => Set<PortalDocFile>();

    /// <summary>
    /// 全局约定:DateTime 列一律映射 timestamp without time zone(北京时间本地时间语义,所见即所存)。
    /// Npgsql 默认 timestamptz 要求 UTC Kind,与本项目单时区业务心智不符。
    /// </summary>
    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        base.ConfigureConventions(configurationBuilder);
        configurationBuilder.Properties<DateTime>().HaveColumnType("timestamp without time zone");
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // 幂等键去重(R6):(user, route, key) 唯一索引是并发仲裁的本体——
        // INSERT 冲突即"第二发",不先查后插,无竞态窗口
        modelBuilder.Entity<IdempotencyRecord>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.Route, x.Key }).IsUnique();
        });

        // 用户-角色(复合主键;删用户/角色连带清理授权关系)
        modelBuilder.Entity<UserRole>(e =>
        {
            e.HasKey(x => new { x.UserId, x.RoleId });
            e.HasOne(x => x.User).WithMany(u => u.UserRoles).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Role).WithMany(r => r.UserRoles).HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Cascade);
        });

        // 角色-菜单授权(删角色连带删授权;删菜单的约束在业务层给友好提示)
        modelBuilder.Entity<RoleMenu>(e =>
        {
            e.HasKey(x => new { x.RoleId, x.MenuId });
            e.HasOne(x => x.Role).WithMany(r => r.RoleMenus).HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Menu).WithMany(m => m.RoleMenus).HasForeignKey(x => x.MenuId).OnDelete(DeleteBehavior.Restrict);
        });

        // 用户-基地关联(按基地数据范围的来源;复合主键防重复挂接;删用户/基地连带清理)
        modelBuilder.Entity<UserBase>(e =>
        {
            e.HasKey(x => new { x.UserId, x.BaseId });
            e.HasOne(x => x.User).WithMany(u => u.UserBases).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Base).WithMany(b => b.UserBases).HasForeignKey(x => x.BaseId).OnDelete(DeleteBehavior.Cascade);
        });

        // 菜单自引用:禁止数据库级联(自引用级联会产生多重路径),删除校验由业务层处理。
        // 审查 L-10:(parent_id, name) 是种子的自然键,库内唯一约束兜底——多实例并发启动
        // 的"先查后插"竞态在数据库层面终结(索引在迁移中以 NULLS NOT DISTINCT 建立,覆盖根节点)
        modelBuilder.Entity<Menu>(e =>
        {
            e.HasOne(x => x.Parent).WithMany(m => m.Children).HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.Perms).IsUnique().HasFilter("perms IS NOT NULL");
            e.HasIndex(x => new { x.ParentId, x.Name }).IsUnique();
        });

        modelBuilder.Entity<User>(e =>
        {
            e.HasIndex(x => x.Username).IsUnique();
            // 两步验证(批次 2):seed 走 Data Protection 密文(varchar 512,Max Lens 经实体特性声明),
            // 恢复码清单为摘要数组——整列 jsonb(消费仲裁按"整列原值全等"做 CAS 单语句重写)
            e.Property(u => u.RecoveryCodes).HasColumnType("jsonb");
        });

        modelBuilder.Entity<Role>(e => e.HasIndex(x => x.Name).IsUnique());

        // 审计日志按时间倒查是唯一访问模式
        modelBuilder.Entity<AuditLog>(e =>
        {
            e.HasIndex(x => x.CreateTime).IsDescending();
            // A-P2-10:审计列表按事件类型等值过滤(AuditEndpoints.ListAsync 的 eventType 条件)
            e.HasIndex(x => x.EventType);
        });

        // 档案与设备:挂接关系一律 Restrict(删除校验由业务层给友好提示)
        // 台账域影子属性 LegacyId:唯一索引支撑 Migrator 种子的幂等 upsert;
        // 不进实体类/DTO/API,仅种子导入与老库对账使用(与普查域 LegacyId 显式属性同构)
        ConfigureLegacyId(modelBuilder.Entity<Base>());
        ConfigureLegacyId(modelBuilder.Entity<Plot>());
        ConfigureLegacyId(modelBuilder.Entity<DeviceClass>());
        ConfigureLegacyId(modelBuilder.Entity<DeviceModel>());
        ConfigureLegacyId(modelBuilder.Entity<Sensor>());
        ConfigureLegacyId(modelBuilder.Entity<ControlDevice>());
        ConfigureLegacyId(modelBuilder.Entity<CommDevice>());
        ConfigureLegacyId(modelBuilder.Entity<Dvr>());
        ConfigureLegacyId(modelBuilder.Entity<Camera>());

        modelBuilder.Entity<Plot>(e =>
        {
            e.HasOne(x => x.Base).WithMany(b => b.Plots).HasForeignKey(x => x.BaseId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.BaseId);
        });

        modelBuilder.Entity<DeviceClass>(e =>
        {
            e.HasOne(x => x.Parent).WithMany(c => c.Children).HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.Name).IsUnique();
        });

        modelBuilder.Entity<DeviceModel>(e =>
        {
            e.HasOne(x => x.Class).WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.Category);
        });

        modelBuilder.Entity<Sensor>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique();
            e.HasOne(x => x.Model).WithMany().HasForeignKey(x => x.ModelId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.CommDevice).WithMany(c => c.Sensors).HasForeignKey(x => x.CommDeviceId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Plot).WithMany().HasForeignKey(x => x.PlotId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.PlotId);
        });

        modelBuilder.Entity<ControlDevice>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique();
            e.HasOne(x => x.Model).WithMany().HasForeignKey(x => x.ModelId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.CommDevice).WithMany().HasForeignKey(x => x.CommDeviceId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Plot).WithMany().HasForeignKey(x => x.PlotId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.PlotId);
        });

        modelBuilder.Entity<ControlLog>(e =>
        {
            e.HasIndex(x => x.LegacyLogId).IsUnique().HasFilter("legacy_log_id IS NOT NULL");
            e.HasIndex(x => new { x.DeviceId, x.CreateTime }).IsDescending(false, true);
            // 安全审查 MP3(2026-09-12):migrator 阀门中继每 5s 按 dispatched_at IS NULL /
            // dispatched_at IS NOT NULL AND executed_at IS NULL 扫描,补前导索引防顺序扫描
            // (migrator 侧 SchemaBootstrap 启动告警即指向本配置)
            e.HasIndex(x => x.DispatchedAt);
            e.HasIndex(x => x.ExecutedAt);
            e.HasOne<ControlDevice>().WithMany().HasForeignKey(x => x.DeviceId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<CommDevice>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique();
            e.HasOne(x => x.Model).WithMany().HasForeignKey(x => x.ModelId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Base).WithMany().HasForeignKey(x => x.BaseId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.BaseId);
        });

        modelBuilder.Entity<Dvr>(e =>
        {
            e.HasOne(x => x.Model).WithMany().HasForeignKey(x => x.ModelId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Base).WithMany().HasForeignKey(x => x.BaseId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.BaseId);
        });

        modelBuilder.Entity<Camera>(e =>
        {
            e.HasOne(x => x.Model).WithMany().HasForeignKey(x => x.ModelId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Dvr).WithMany().HasForeignKey(x => x.DvrId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Plot).WithMany().HasForeignKey(x => x.PlotId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.PlotId);
        });

        // 传感器流水:分区键必须进主键(PG 硬性规则);父表索引自动级联到全部分区;
        // 查询一律带 RecordedAt 范围条件以触发分区裁剪(接口层已强制)。
        // 审查 M-1:(sensor_id, recorded_at) 提升为唯一——业务幂等键,含分区键满足 PG
        // 分区唯一约束要求;重试/并发重放在数据库层面终结重复读数
        modelBuilder.Entity<SensorReading>(e =>
        {
            e.HasKey(x => new { x.Id, x.RecordedAt });
            e.Property(x => x.Id).UseIdentityByDefaultColumn();
            e.HasOne(x => x.Sensor).WithMany().HasForeignKey(x => x.SensorId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.SensorId, x.RecordedAt }).IsUnique();
        });

        // 告警事件:同 sensor_readings 的分区表约定(分区键进主键/索引级联/查询强制带时间范围);
        // 多态 Target 不建 FK;复合索引同时服务静默期去重与列表按设备筛选
        modelBuilder.Entity<AlertEvent>(e =>
        {
            e.HasKey(x => new { x.Id, x.OccurredAt });
            e.Property(x => x.Id).UseIdentityByDefaultColumn();
            e.HasIndex(x => new { x.TargetType, x.TargetId, x.OccurredAt });
            // 审查 XS-PERF-02:默认列表(isRead 不传)按 occurred_at DESC 排序 + Count,
            // 需要以 occurred_at 为无过滤前导列的全量索引。同列建两条索引必须用带名称的 HasIndex 重载
            // (lambda 重载按属性集识别为同一索引,后写会覆盖先写),且数据库名必须显式指定——
            // HasIndex 的名称参数只是配置标识,不决定库内索引名,否则后者被自动去重成 ..._at1
            e.HasIndex([nameof(AlertEvent.OccurredAt)], "ix_alert_events_occurred_at")
                .HasDatabaseName("ix_alert_events_occurred_at");
            // 未读数轮询(unread-count/标读广播)专用:部分索引只含未读行,CountAsync(!IsRead) 走索引免全分区扫描
            e.HasIndex([nameof(AlertEvent.OccurredAt)], "ix_alert_events_occurred_at_unread")
                .HasDatabaseName("ix_alert_events_occurred_at_unread")
                .HasFilter("is_read = false");
        });

        // 系统设置:键即主键(string),天然唯一。
        // 审查 R-1/N-32(2026-09-09):兑现 SettingEndpoints 注释承诺的并发保护——xmin 行版本映射,
        // 并发 PUT 抛 DbUpdateConcurrencyException 统一转 409,不再 last-write-wins 静默覆盖。
        // 写法:xmin 影子列(uint, IsRowVersion)= PostgreSQL 系统列的官方映射
        // (Npgsql 10 已移除旧 UseXminAsConcurrencyToken 扩展,该写法版本无关)
        modelBuilder.Entity<SystemSetting>(e =>
        {
            e.HasKey(x => x.Key);
            e.Property<uint>("xmin").IsRowVersion();
        });

        // 普查域:LegacyId 唯一索引支撑一次性导入的幂等 upsert;挂接关系一律 Restrict(删除校验业务层提示)
        modelBuilder.Entity<CensusGeography>(e =>
        {
            e.HasOne(x => x.Parent).WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.LegacyId).IsUnique();
        });
        modelBuilder.Entity<CensusAnnualStat>(e =>
        {
            e.HasOne(x => x.Geography).WithMany().HasForeignKey(x => x.GeographyId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.LegacyId).IsUnique();
            // A-P2-10:年度统计列表按产业/年度过滤(普查-年度统计 ListAnnualAsync)
            e.HasIndex(x => x.Industry);
            e.HasIndex(x => x.Year);
        });
        modelBuilder.Entity<CensusIndustrialArea>(e =>
        {
            e.HasOne(x => x.Geography).WithMany().HasForeignKey(x => x.GeographyId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.LegacyId).IsUnique();
            // A-P2-10:产业面积列表按产业过滤(ListIndustrialAsync)
            e.HasIndex(x => x.Industry);
        });
        modelBuilder.Entity<CensusVarietySurvey>(e =>
        {
            e.HasOne(x => x.Geography).WithMany().HasForeignKey(x => x.GeographyId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.PlantItem).WithMany().HasForeignKey(x => x.PlantItemId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.LegacyId).IsUnique();
            // A-P2-10:品种普查列表按产业/年度过滤(ListVarietyAsync)
            e.HasIndex(x => x.Industry);
            e.HasIndex(x => x.Year);
        });
        modelBuilder.Entity<CensusPlantCategory>(e =>
        {
            e.HasOne(x => x.Parent).WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.LegacyId).IsUnique();
        });
        modelBuilder.Entity<CensusPlantItem>(e =>
        {
            e.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.LegacyId).IsUnique();
        });
        modelBuilder.Entity<CensusLandProportion>(e => e.HasIndex(x => x.LegacyId).IsUnique());
        modelBuilder.Entity<CensusOutputRanking>(e => e.HasIndex(x => x.LegacyId).IsUnique());
        modelBuilder.Entity<CensusEntity>(e =>
        {
            e.HasOne(x => x.Geography).WithMany().HasForeignKey(x => x.GeographyId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.GeographyId);
            e.HasIndex(x => x.LegacyId).IsUnique();
            // A-P2-10:实体列表/地图点位按 State/Industry/EntityType 过滤(CensusEntityEndpoints 查询条件)
            e.HasIndex(x => x.State);
            e.HasIndex(x => x.Industry);
            e.HasIndex(x => x.EntityType);
        });

        // 门户域(方案 §4.2):账号体系与管理端分家(不建任何到 users 的外键);
        // 栏目/文章 LegacyId 唯一索引支撑老库 ws_* 一次性导入的幂等 upsert;
        // 文章列表唯一访问模式 = 按栏目按发布时间倒序(复合索引同时服务频道过滤与排序)
        modelBuilder.Entity<PortalUser>(e =>
        {
            e.HasIndex(x => x.LoginName).IsUnique();
            e.HasIndex(x => x.LegacyId).IsUnique();
        });
        modelBuilder.Entity<PortalCategory>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.HasIndex(x => x.LegacyId).IsUnique();
        });
        modelBuilder.Entity<PortalArticle>(e =>
        {
            e.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.CategoryId);
            e.HasIndex(x => x.LegacyId).IsUnique();
            e.HasIndex(x => new { x.CategoryId, x.PublishedAt }).IsDescending(false, true);
        });
        modelBuilder.Entity<PortalSupplyDemand>(e =>
        {
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.LegacyId).IsUnique();
            // 公开列表 = Status=Published 按创建时间倒序;管理端审核队列 = Status 过滤
            e.HasIndex(x => new { x.Status, x.CreateTime }).IsDescending(false, true);
        });

        // 门户项目域(P4,与管理端 OA 项目域合流共用):公示→申报→验收三级;
        // 申报唯一访问模式 = 按公示(前台列表)+按用户(我的申报)+按状态(审核队列)
        modelBuilder.Entity<PortalProjectPublicity>(e =>
        {
            e.HasIndex(x => x.LegacyId).IsUnique();
            e.HasIndex(x => x.Active);
        });
        modelBuilder.Entity<PortalProjectApply>(e =>
        {
            e.HasOne(x => x.Publicity).WithMany().HasForeignKey(x => x.PublicityId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.PublicityId);
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.LegacyId).IsUnique();
            e.HasIndex(x => new { x.Status, x.CreateTime }).IsDescending(false, true);
            // 审查 M-2:同一用户同一公示至多一条在途(Pending=1)或已通过(Approved=2)的申报——
            // 部分唯一索引兜底 AnyAsync 查重的 TOCTOU 竞态(索引在迁移中手写,与该声明保持一致)
            e.HasIndex(x => new { x.PublicityId, x.UserId }).IsUnique().HasFilter("status IN (1, 2)");
        });
        modelBuilder.Entity<PortalProjectAcceptance>(e =>
        {
            e.HasOne(x => x.Apply).WithOne(a => a.Acceptance).HasForeignKey<PortalProjectAcceptance>(x => x.ApplyId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.ApplyId).IsUnique();
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.LegacyId).IsUnique();
        });

        // 门户咨询线程:同一 user_id 的消息按时间正序读取(线程页唯一访问模式);
        // 管理端队列 = 存在未读 User 行的线程(部分索引只含未读行)
        modelBuilder.Entity<PortalMessage>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.CreateTime });
            e.HasIndex(x => x.CreateTime).HasFilter("read_by_staff = false AND sender = 0");
            e.HasIndex(x => x.LegacyId).IsUnique();
        });

        // 门户文档附件归属(FIX-06):门禁逐文件校验的唯一访问模式 = 按 URL 全等查归属,
        // url 唯一索引同时是查询索引;"我的材料"反查按 owner_user_id
        modelBuilder.Entity<PortalDocFile>(e =>
        {
            e.HasIndex(x => x.Url).IsUnique();
            e.HasIndex(x => x.OwnerUserId);
        });
    }

    /// <summary>台账域老库锚点:影子属性 LegacyId(bigint,可空)+唯一索引,幂等种子与对账专用。</summary>
    private static void ConfigureLegacyId(EntityTypeBuilder entity)
    {
        entity.Property<long?>("LegacyId");
        entity.HasIndex("LegacyId").IsUnique();
    }
}
