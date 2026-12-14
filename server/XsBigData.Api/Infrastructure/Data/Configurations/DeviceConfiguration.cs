using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using XsBigData.Api.Domain.Device;

namespace XsBigData.Api.Infrastructure.Data.Configurations;

// 审查修复 2026-10-07 A-5:实体配置自 XsBigDataDbContext.OnModelCreating 按域机械拆出(设备域)。
// 档案与设备:挂接关系一律 Restrict(删除校验由业务层给友好提示)
// 台账实体(ControlLog/SensorReading 除外)均挂 LegacyId 影子属性,见 LegacyIdShadowProperty。

internal sealed class DeviceClassConfiguration : IEntityTypeConfiguration<DeviceClass>
{
    public void Configure(EntityTypeBuilder<DeviceClass> builder)
    {
        LegacyIdShadowProperty.Configure(builder);
        builder.HasOne(x => x.Parent).WithMany(c => c.Children).HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.Name).IsUnique();
    }
}

internal sealed class DeviceModelConfiguration : IEntityTypeConfiguration<DeviceModel>
{
    public void Configure(EntityTypeBuilder<DeviceModel> builder)
    {
        LegacyIdShadowProperty.Configure(builder);
        builder.HasOne(x => x.Class).WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.Category);
    }
}

internal sealed class SensorConfiguration : IEntityTypeConfiguration<Sensor>
{
    public void Configure(EntityTypeBuilder<Sensor> builder)
    {
        LegacyIdShadowProperty.Configure(builder);
        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasOne(x => x.Model).WithMany().HasForeignKey(x => x.ModelId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.CommDevice).WithMany(c => c.Sensors).HasForeignKey(x => x.CommDeviceId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.Plot).WithMany().HasForeignKey(x => x.PlotId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.PlotId);
    }
}

internal sealed class ControlDeviceConfiguration : IEntityTypeConfiguration<ControlDevice>
{
    public void Configure(EntityTypeBuilder<ControlDevice> builder)
    {
        LegacyIdShadowProperty.Configure(builder);
        builder.HasOne(x => x.SourceBase).WithMany().HasForeignKey(x => x.SourceBaseId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasOne(x => x.Model).WithMany().HasForeignKey(x => x.ModelId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.CommDevice).WithMany().HasForeignKey(x => x.CommDeviceId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.Plot).WithMany().HasForeignKey(x => x.PlotId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.PlotId);
    }
}

internal sealed class ControlLogConfiguration : IEntityTypeConfiguration<ControlLog>
{
    public void Configure(EntityTypeBuilder<ControlLog> builder)
    {
        builder.HasIndex(x => x.LegacyLogId).IsUnique().HasFilter("legacy_log_id IS NOT NULL");
        builder.HasIndex(x => new { x.DeviceId, x.CreateTime }).IsDescending(false, true);
        // 安全审查 MP3(2026-09-12):migrator 阀门中继每 5s 按 dispatched_at IS NULL /
        // dispatched_at IS NOT NULL AND executed_at IS NULL 扫描,补前导索引防顺序扫描
        // (migrator 侧 SchemaBootstrap 启动告警即指向本配置)
        builder.HasIndex(x => x.DispatchedAt);
        builder.HasIndex(x => x.ExecutedAt);
        // S4-01:每设备单活动命令的数据库兜底。应用层 advisory lock 串行化并发下发,
        // 本唯一索引保证任何写入方(含绕过 API 的旧进程)都无法让同一设备出现第二条活动命令。
        // 过滤条件必须与 ValveCommandStates.ActiveStates 完全一致(生成列派生口径见下)。
        builder.HasIndex(x => x.DeviceId)
            .IsUnique()
            .HasFilter("dispatch_state IN ('pending', 'dispatching', 'dispatched', 'unverified')")
            .HasDatabaseName("ux_control_logs_device_active");
        // 生成列:状态由兼容列派生,旧写入方只更新 dispatched_at/executed_at 时自动跟随。
        builder.Property(x => x.DispatchState)
            .HasColumnName("dispatch_state")
            .HasComputedColumnSql(
                """
                CASE
                    WHEN executed_at IS NOT NULL THEN 'closed'
                    WHEN superseded_at IS NOT NULL THEN 'superseded'
                    WHEN dispatch_hold_reason IS NOT NULL THEN 'unverified'
                    WHEN dispatched_at IS NOT NULL THEN 'dispatched'
                    WHEN dispatching_at IS NOT NULL THEN 'dispatching'
                    ELSE 'pending'
                END
                """,
                stored: true);
        builder.HasOne<ControlDevice>().WithMany().HasForeignKey(x => x.DeviceId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class CommDeviceConfiguration : IEntityTypeConfiguration<CommDevice>
{
    public void Configure(EntityTypeBuilder<CommDevice> builder)
    {
        LegacyIdShadowProperty.Configure(builder);
        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasOne(x => x.Model).WithMany().HasForeignKey(x => x.ModelId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.Base).WithMany().HasForeignKey(x => x.BaseId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.BaseId);
    }
}

internal sealed class DvrConfiguration : IEntityTypeConfiguration<Dvr>
{
    public void Configure(EntityTypeBuilder<Dvr> builder)
    {
        LegacyIdShadowProperty.Configure(builder);
        builder.HasOne(x => x.Model).WithMany().HasForeignKey(x => x.ModelId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.Base).WithMany().HasForeignKey(x => x.BaseId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.BaseId);
    }
}

internal sealed class CameraConfiguration : IEntityTypeConfiguration<Camera>
{
    public void Configure(EntityTypeBuilder<Camera> builder)
    {
        LegacyIdShadowProperty.Configure(builder);
        builder.HasOne(x => x.Model).WithMany().HasForeignKey(x => x.ModelId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.Dvr).WithMany().HasForeignKey(x => x.DvrId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.Plot).WithMany().HasForeignKey(x => x.PlotId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.PlotId);
    }
}

// 传感器流水:分区键必须进主键(PG 硬性规则);父表索引自动级联到全部分区;
// 查询一律带 RecordedAt 范围条件以触发分区裁剪(接口层已强制)。
// 审查 M-1:(sensor_id, recorded_at) 提升为唯一——业务幂等键,含分区键满足 PG
// 分区唯一约束要求;重试/并发重放在数据库层面终结重复读数
internal sealed class SensorReadingConfiguration : IEntityTypeConfiguration<SensorReading>
{
    public void Configure(EntityTypeBuilder<SensorReading> builder)
    {
        builder.HasKey(x => new { x.Id, x.RecordedAt });
        builder.Property(x => x.Id).UseIdentityByDefaultColumn();
        builder.HasOne(x => x.Sensor).WithMany().HasForeignKey(x => x.SensorId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.SensorId, x.RecordedAt }).IsUnique();
    }
}
