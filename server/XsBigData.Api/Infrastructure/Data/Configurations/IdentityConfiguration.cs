using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using XsBigData.Api.Domain.Identity;

namespace XsBigData.Api.Infrastructure.Data.Configurations;

// 审查修复 2026-10-07 A-5:实体配置自 XsBigDataDbContext.OnModelCreating 按域机械拆出(身份域)。

/// <summary>用户-角色(复合主键;删用户/角色连带清理授权关系)</summary>
internal sealed class UserRoleConfiguration : IEntityTypeConfiguration<UserRole>
{
    public void Configure(EntityTypeBuilder<UserRole> builder)
    {
        builder.HasKey(x => new { x.UserId, x.RoleId });
        builder.HasOne(x => x.User).WithMany(u => u.UserRoles).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.Role).WithMany(r => r.UserRoles).HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Cascade);
    }
}

// 角色-菜单授权(删角色连带删授权;删菜单的约束在业务层给友好提示)
internal sealed class RoleMenuConfiguration : IEntityTypeConfiguration<RoleMenu>
{
    public void Configure(EntityTypeBuilder<RoleMenu> builder)
    {
        builder.HasKey(x => new { x.RoleId, x.MenuId });
        builder.HasOne(x => x.Role).WithMany(r => r.RoleMenus).HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.Menu).WithMany(m => m.RoleMenus).HasForeignKey(x => x.MenuId).OnDelete(DeleteBehavior.Restrict);
    }
}

// 用户-基地关联(按基地数据范围的来源;复合主键防重复挂接;删用户/基地连带清理)
internal sealed class UserBaseConfiguration : IEntityTypeConfiguration<UserBase>
{
    public void Configure(EntityTypeBuilder<UserBase> builder)
    {
        builder.HasKey(x => new { x.UserId, x.BaseId });
        builder.HasOne(x => x.User).WithMany(u => u.UserBases).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.Base).WithMany(b => b.UserBases).HasForeignKey(x => x.BaseId).OnDelete(DeleteBehavior.Cascade);
    }
}

// 菜单自引用:禁止数据库级联(自引用级联会产生多重路径),删除校验由业务层处理。
// 审查 L-10:(parent_id, name) 是种子的自然键,库内唯一约束兜底——多实例并发启动
// 的"先查后插"竞态在数据库层面终结(索引在迁移中以 NULLS NOT DISTINCT 建立,覆盖根节点)
internal sealed class MenuConfiguration : IEntityTypeConfiguration<Menu>
{
    public void Configure(EntityTypeBuilder<Menu> builder)
    {
        builder.HasOne(x => x.Parent).WithMany(m => m.Children).HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.Perms).IsUnique().HasFilter("perms IS NOT NULL");
        builder.HasIndex(x => new { x.ParentId, x.Name }).IsUnique();
    }
}

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.HasIndex(x => x.Username).IsUnique();
        // 两步验证(批次 2):seed 走 Data Protection 密文(varchar 512,Max Lens 经实体特性声明),
        // 恢复码清单为摘要数组——整列 jsonb(消费仲裁按"整列原值全等"做 CAS 单语句重写)
        builder.Property(u => u.RecoveryCodes).HasColumnType("jsonb");
    }
}

internal sealed class RoleConfiguration : IEntityTypeConfiguration<Role>
{
    public void Configure(EntityTypeBuilder<Role> builder) => builder.HasIndex(x => x.Name).IsUnique();
}
