using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using XsBigData.Api.Domain.Audit;

namespace XsBigData.Api.Infrastructure.Data.Configurations;

// 审查修复 2026-10-07 A-5:实体配置自 XsBigDataDbContext.OnModelCreating 按域机械拆出
// (审计与幂等域——审计日志与幂等记录同属运行留痕横切件,IdempotencyRecord 实体在 Infrastructure/)。

// 幂等键去重(R6):(user, route, key) 唯一索引是并发仲裁的本体——
// INSERT 冲突即"第二发",不先查后插,无竞态窗口
internal sealed class IdempotencyRecordConfiguration : IEntityTypeConfiguration<IdempotencyRecord>
{
    public void Configure(EntityTypeBuilder<IdempotencyRecord> builder)
    {
        builder.HasIndex(x => new { x.UserId, x.Route, x.Key }).IsUnique();
    }
}

// 审计日志按时间倒查是唯一访问模式
internal sealed class AuditLogConfiguration : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> builder)
    {
        builder.HasIndex(x => x.CreateTime).IsDescending();
        // A-P2-10:审计列表按事件类型等值过滤(AuditEndpoints.ListAsync 的 eventType 条件)
        builder.HasIndex(x => x.EventType);
    }
}
