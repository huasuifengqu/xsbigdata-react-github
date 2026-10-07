using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace XsBigData.Api.Infrastructure.Data.Configurations;

// 台账域影子属性 LegacyId:唯一索引支撑 Migrator 种子的幂等 upsert;
// 不进实体类/DTO/API,仅种子导入与老库对账使用(与普查域 LegacyId 显式属性同构)。
// 审查修复 2026-10-07 A-5:原 DbContext 私有方法 ConfigureLegacyId 被档案域(Base/Plot)
// 与设备域(7 类台账实体)共用,拆分时上移为本共享辅助,代码一字未改。

/// <summary>台账域老库锚点:影子属性 LegacyId(bigint,可空)+唯一索引,幂等种子与对账专用。</summary>
internal static class LegacyIdShadowProperty
{
    public static void Configure(EntityTypeBuilder entity)
    {
        entity.Property<long?>("LegacyId");
        entity.HasIndex("LegacyId").IsUnique();
    }
}
