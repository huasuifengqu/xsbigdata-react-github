using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using XsBigData.Api.Domain.System;

namespace XsBigData.Api.Infrastructure.Data.Configurations;

// 审查修复 2026-10-07 A-5:实体配置自 XsBigDataDbContext.OnModelCreating 按域机械拆出(系统域)。

// 系统设置:键即主键(string),天然唯一。
// 审查 R-1/N-32(2026-09-09):兑现 SettingEndpoints 注释承诺的并发保护——xmin 行版本映射,
// 并发 PUT 抛 DbUpdateConcurrencyException 统一转 409,不再 last-write-wins 静默覆盖。
// 写法:xmin 影子列(uint, IsRowVersion)= PostgreSQL 系统列的官方映射
// (Npgsql 10 已移除旧 UseXminAsConcurrencyToken 扩展,该写法版本无关)
internal sealed class SystemSettingConfiguration : IEntityTypeConfiguration<SystemSetting>
{
    public void Configure(EntityTypeBuilder<SystemSetting> builder)
    {
        builder.HasKey(x => x.Key);
        builder.Property<uint>("xmin").IsRowVersion();
    }
}
