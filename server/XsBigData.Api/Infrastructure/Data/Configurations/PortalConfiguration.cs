using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using XsBigData.Api.Domain.Portal;

namespace XsBigData.Api.Infrastructure.Data.Configurations;

// 审查修复 2026-10-07 A-5:实体配置自 XsBigDataDbContext.OnModelCreating 按域机械拆出(门户域)。

// 门户域(方案 §4.2):账号体系与管理端分家(不建任何到 users 的外键);
// 栏目/文章 LegacyId 唯一索引支撑老库 ws_* 一次性导入的幂等 upsert;
// 文章列表唯一访问模式 = 按栏目按发布时间倒序(复合索引同时服务频道过滤与排序)
internal sealed class PortalUserConfiguration : IEntityTypeConfiguration<PortalUser>
{
    public void Configure(EntityTypeBuilder<PortalUser> builder)
    {
        builder.HasIndex(x => x.LoginName).IsUnique();
        builder.HasIndex(x => x.LegacyId).IsUnique();
    }
}

internal sealed class PortalCategoryConfiguration : IEntityTypeConfiguration<PortalCategory>
{
    public void Configure(EntityTypeBuilder<PortalCategory> builder)
    {
        builder.HasIndex(x => x.Slug).IsUnique();
        builder.HasIndex(x => x.LegacyId).IsUnique();
    }
}

internal sealed class PortalArticleConfiguration : IEntityTypeConfiguration<PortalArticle>
{
    public void Configure(EntityTypeBuilder<PortalArticle> builder)
    {
        builder.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.CategoryId);
        builder.HasIndex(x => x.LegacyId).IsUnique();
        builder.HasIndex(x => new { x.CategoryId, x.PublishedAt }).IsDescending(false, true);
    }
}

internal sealed class PortalSupplyDemandConfiguration : IEntityTypeConfiguration<PortalSupplyDemand>
{
    public void Configure(EntityTypeBuilder<PortalSupplyDemand> builder)
    {
        builder.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.UserId);
        builder.HasIndex(x => x.LegacyId).IsUnique();
        // 公开列表 = Status=Published 按创建时间倒序;管理端审核队列 = Status 过滤
        builder.HasIndex(x => new { x.Status, x.CreateTime }).IsDescending(false, true);
    }
}

// 门户项目域(P4,与管理端 OA 项目域合流共用):公示→申报→验收三级;
// 申报唯一访问模式 = 按公示(前台列表)+按用户(我的申报)+按状态(审核队列)
internal sealed class PortalProjectPublicityConfiguration : IEntityTypeConfiguration<PortalProjectPublicity>
{
    public void Configure(EntityTypeBuilder<PortalProjectPublicity> builder)
    {
        builder.HasIndex(x => x.LegacyId).IsUnique();
        builder.HasIndex(x => x.Active);
    }
}

internal sealed class PortalProjectApplyConfiguration : IEntityTypeConfiguration<PortalProjectApply>
{
    public void Configure(EntityTypeBuilder<PortalProjectApply> builder)
    {
        builder.HasOne(x => x.Publicity).WithMany().HasForeignKey(x => x.PublicityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.PublicityId);
        builder.HasIndex(x => x.UserId);
        builder.HasIndex(x => x.LegacyId).IsUnique();
        builder.HasIndex(x => new { x.Status, x.CreateTime }).IsDescending(false, true);
        // 审查 M-2:同一用户同一公示至多一条在途(Pending=1)或已通过(Approved=2)的申报——
        // 部分唯一索引兜底 AnyAsync 查重的 TOCTOU 竞态(索引在迁移中手写,与该声明保持一致)
        builder.HasIndex(x => new { x.PublicityId, x.UserId }).IsUnique().HasFilter("status IN (1, 2)");
    }
}

internal sealed class PortalProjectAcceptanceConfiguration : IEntityTypeConfiguration<PortalProjectAcceptance>
{
    public void Configure(EntityTypeBuilder<PortalProjectAcceptance> builder)
    {
        builder.HasOne(x => x.Apply).WithOne(a => a.Acceptance).HasForeignKey<PortalProjectAcceptance>(x => x.ApplyId)
            .OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.ApplyId).IsUnique();
        builder.HasIndex(x => x.UserId);
        builder.HasIndex(x => x.LegacyId).IsUnique();
    }
}

// 门户咨询线程:同一 user_id 的消息按时间正序读取(线程页唯一访问模式);
// 管理端队列 = 存在未读 User 行的线程(部分索引只含未读行)
internal sealed class PortalMessageConfiguration : IEntityTypeConfiguration<PortalMessage>
{
    public void Configure(EntityTypeBuilder<PortalMessage> builder)
    {
        builder.HasIndex(x => new { x.UserId, x.CreateTime });
        builder.HasIndex(x => x.CreateTime).HasFilter("read_by_staff = false AND sender = 0");
        builder.HasIndex(x => x.LegacyId).IsUnique();
    }
}

// 门户文档附件归属(FIX-06):门禁逐文件校验的唯一访问模式 = 按 URL 全等查归属,
// url 唯一索引同时是查询索引;"我的材料"反查按 owner_user_id
internal sealed class PortalDocFileConfiguration : IEntityTypeConfiguration<PortalDocFile>
{
    public void Configure(EntityTypeBuilder<PortalDocFile> builder)
    {
        builder.HasIndex(x => x.Url).IsUnique();
        builder.HasIndex(x => x.OwnerUserId);
        // 旧版本未写入 State，数据库默认按完成登记；新版本的 Reserved=0 必须显式落库。
        builder.Property(x => x.State)
            .HasDefaultValue(PortalDocFileState.Completed)
            .HasSentinel(PortalDocFileState.Completed);
        builder.HasIndex(x => new { x.OwnerUserId, x.State });
        builder.HasIndex(x => x.State);
    }
}
