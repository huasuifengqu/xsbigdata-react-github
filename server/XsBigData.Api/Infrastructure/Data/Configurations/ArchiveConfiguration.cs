using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using XsBigData.Api.Domain.Archive;

namespace XsBigData.Api.Infrastructure.Data.Configurations;

// 审查修复 2026-10-07 A-5:实体配置自 XsBigDataDbContext.OnModelCreating 按域机械拆出(档案域)。
// 档案与设备:挂接关系一律 Restrict(删除校验由业务层给友好提示)

internal sealed class BaseConfiguration : IEntityTypeConfiguration<Base>
{
    public void Configure(EntityTypeBuilder<Base> builder) => LegacyIdShadowProperty.Configure(builder);
}

internal sealed class PlotConfiguration : IEntityTypeConfiguration<Plot>
{
    public void Configure(EntityTypeBuilder<Plot> builder)
    {
        LegacyIdShadowProperty.Configure(builder);
        builder.HasOne(x => x.Base).WithMany(b => b.Plots).HasForeignKey(x => x.BaseId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.BaseId);
    }
}
