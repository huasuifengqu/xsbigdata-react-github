using Microsoft.EntityFrameworkCore;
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
/// 审查修复 2026-10-07 A-5:39 个实体的配置按域拆分至 Configurations/(8 个域配置文件),
/// 本类只保留全局约定(ConfigureConventions)、DbSet 与配置装配入口。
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

    /// <summary>告警通知任务(审查修复 2026-12-10 P2-1):原子领取 + 三态结果,防漏发与重复发送。</summary>
    public DbSet<AlertNotificationTask> AlertNotificationTasks => Set<AlertNotificationTask>();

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

    /// <summary>实体配置按域聚合在 Configurations/(A-5),程序集扫描一次性装配。</summary>
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(XsBigDataDbContext).Assembly);
    }
}
