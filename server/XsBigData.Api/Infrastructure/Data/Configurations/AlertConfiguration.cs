using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using XsBigData.Api.Domain.Alert;

namespace XsBigData.Api.Infrastructure.Data.Configurations;

// 审查修复 2026-10-07 A-5:实体配置自 XsBigDataDbContext.OnModelCreating 按域机械拆出(告警域)。

// 告警事件:同 sensor_readings 的分区表约定(分区键进主键/索引级联/查询强制带时间范围);
// 多态 Target 不建 FK;复合索引同时服务静默期去重与列表按设备筛选
internal sealed class AlertEventConfiguration : IEntityTypeConfiguration<AlertEvent>
{
    public void Configure(EntityTypeBuilder<AlertEvent> builder)
    {
        builder.HasKey(x => new { x.Id, x.OccurredAt });
        builder.Property(x => x.Id).UseIdentityByDefaultColumn();
        builder.HasIndex(x => new { x.TargetType, x.TargetId, x.OccurredAt });
        // 审查 XS-PERF-02:默认列表(isRead 不传)按 occurred_at DESC 排序 + Count,
        // 需要以 occurred_at 为无过滤前导列的全量索引。同列建两条索引必须用带名称的 HasIndex 重载
        // (lambda 重载按属性集识别为同一索引,后写会覆盖先写),且数据库名必须显式指定——
        // HasIndex 的名称参数只是配置标识,不决定库内索引名,否则后者被自动去重成 ..._at1
        builder.HasIndex([nameof(AlertEvent.OccurredAt)], "ix_alert_events_occurred_at")
            .HasDatabaseName("ix_alert_events_occurred_at");
        // 未读数轮询(unread-count/标读广播)专用:部分索引只含未读行,CountAsync(!IsRead) 走索引免全分区扫描
        builder.HasIndex([nameof(AlertEvent.OccurredAt)], "ix_alert_events_occurred_at_unread")
            .HasDatabaseName("ix_alert_events_occurred_at_unread")
            .HasFilter("is_read = false");
    }
}
