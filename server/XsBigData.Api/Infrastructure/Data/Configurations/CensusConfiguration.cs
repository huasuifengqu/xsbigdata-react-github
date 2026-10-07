using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using XsBigData.Api.Domain.Census;

namespace XsBigData.Api.Infrastructure.Data.Configurations;

// 审查修复 2026-10-07 A-5:实体配置自 XsBigDataDbContext.OnModelCreating 按域机械拆出(普查域)。

// 普查域:LegacyId 唯一索引支撑一次性导入的幂等 upsert;挂接关系一律 Restrict(删除校验业务层提示)
internal sealed class CensusGeographyConfiguration : IEntityTypeConfiguration<CensusGeography>
{
    public void Configure(EntityTypeBuilder<CensusGeography> builder)
    {
        builder.HasOne(x => x.Parent).WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.LegacyId).IsUnique();
    }
}

internal sealed class CensusAnnualStatConfiguration : IEntityTypeConfiguration<CensusAnnualStat>
{
    public void Configure(EntityTypeBuilder<CensusAnnualStat> builder)
    {
        builder.HasOne(x => x.Geography).WithMany().HasForeignKey(x => x.GeographyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.LegacyId).IsUnique();
        // A-P2-10:年度统计列表按产业/年度过滤(普查-年度统计 ListAnnualAsync)
        builder.HasIndex(x => x.Industry);
        builder.HasIndex(x => x.Year);
    }
}

internal sealed class CensusIndustrialAreaConfiguration : IEntityTypeConfiguration<CensusIndustrialArea>
{
    public void Configure(EntityTypeBuilder<CensusIndustrialArea> builder)
    {
        builder.HasOne(x => x.Geography).WithMany().HasForeignKey(x => x.GeographyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.LegacyId).IsUnique();
        // A-P2-10:产业面积列表按产业过滤(ListIndustrialAsync)
        builder.HasIndex(x => x.Industry);
    }
}

internal sealed class CensusVarietySurveyConfiguration : IEntityTypeConfiguration<CensusVarietySurvey>
{
    public void Configure(EntityTypeBuilder<CensusVarietySurvey> builder)
    {
        builder.HasOne(x => x.Geography).WithMany().HasForeignKey(x => x.GeographyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(x => x.PlantItem).WithMany().HasForeignKey(x => x.PlantItemId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.LegacyId).IsUnique();
        // A-P2-10:品种普查列表按产业/年度过滤(ListVarietyAsync)
        builder.HasIndex(x => x.Industry);
        builder.HasIndex(x => x.Year);
    }
}

internal sealed class CensusPlantCategoryConfiguration : IEntityTypeConfiguration<CensusPlantCategory>
{
    public void Configure(EntityTypeBuilder<CensusPlantCategory> builder)
    {
        builder.HasOne(x => x.Parent).WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.LegacyId).IsUnique();
    }
}

internal sealed class CensusPlantItemConfiguration : IEntityTypeConfiguration<CensusPlantItem>
{
    public void Configure(EntityTypeBuilder<CensusPlantItem> builder)
    {
        builder.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.LegacyId).IsUnique();
    }
}

internal sealed class CensusLandProportionConfiguration : IEntityTypeConfiguration<CensusLandProportion>
{
    public void Configure(EntityTypeBuilder<CensusLandProportion> builder) => builder.HasIndex(x => x.LegacyId).IsUnique();
}

internal sealed class CensusOutputRankingConfiguration : IEntityTypeConfiguration<CensusOutputRanking>
{
    public void Configure(EntityTypeBuilder<CensusOutputRanking> builder) => builder.HasIndex(x => x.LegacyId).IsUnique();
}

internal sealed class CensusEntityConfiguration : IEntityTypeConfiguration<CensusEntity>
{
    public void Configure(EntityTypeBuilder<CensusEntity> builder)
    {
        builder.HasOne(x => x.Geography).WithMany().HasForeignKey(x => x.GeographyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.GeographyId);
        builder.HasIndex(x => x.LegacyId).IsUnique();
        // A-P2-10:实体列表/地图点位按 State/Industry/EntityType 过滤(CensusEntityEndpoints 查询条件)
        builder.HasIndex(x => x.State);
        builder.HasIndex(x => x.Industry);
        builder.HasIndex(x => x.EntityType);
    }
}
