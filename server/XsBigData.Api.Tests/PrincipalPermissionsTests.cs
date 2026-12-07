using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>CanActOn 越权判定:目标权限集必须是操作者权限集的子集。</summary>
public class PrincipalPermissionsTests
{
    private static IReadOnlySet<string> Set(params string[] codes) =>
        new HashSet<string>(codes, StringComparer.Ordinal);

    [Fact]
    public void 目标是操作者子集时允许操作()
    {
        // Arrange:操作者拥有 user:add / user:edit,目标只申请 user:add
        var actor = Set("user:add", "user:edit");
        var target = Set("user:add");

        // Act
        var allowed = PrincipalPermissions.CanActOn(actor, target);

        // Assert
        Assert.True(allowed);
    }

    [Fact]
    public void 目标含操作者没有的权限码时拒绝()
    {
        // Arrange:目标申请了操作者不具备的 user:assignRole
        var actor = Set("user:add");
        var target = Set("user:add", "user:assignRole");

        // Act
        var allowed = PrincipalPermissions.CanActOn(actor, target);

        // Assert
        Assert.False(allowed);
    }

    [Fact]
    public void 目标为空集时始终放行()
    {
        // Arrange:新建无角色账号/授权空菜单集,目标为空
        var actor = Set();
        var target = Set();

        // Act
        var allowed = PrincipalPermissions.CanActOn(actor, target);

        // Assert
        Assert.True(allowed);
    }

    [Fact]
    public void 操作者为空集且目标非空时拒绝()
    {
        // Arrange:无任何权限码的操作者尝试授予任何权限
        var actor = Set();
        var target = Set("user:add");

        // Act
        var allowed = PrincipalPermissions.CanActOn(actor, target);

        // Assert
        Assert.False(allowed);
    }

    [Fact]
    public void 权限码比较区分大小写()
    {
        // Arrange:权限码为 Ordinal 精确匹配,user:ADD ≠ user:add
        var actor = Set("user:add");
        var target = Set("user:ADD");

        // Act
        var allowed = PrincipalPermissions.CanActOn(actor, target);

        // Assert
        Assert.False(allowed);
    }

    [Fact]
    public void 全量权限码常量表非空且含普查读取码()
    {
        // Arrange/Act/Assert:All 集来自 AppPermissions 注册表,保证不为空(空集会让超管判定失义)
        Assert.NotEmpty(PrincipalPermissions.All);
        Assert.Contains(AppPermissions.CensusSurveyList, PrincipalPermissions.All);
    }

    [Fact]
    public void 公共权限集合不可写且保留注册顺序()
    {
        Assert.False(AppPermissions.All is string[]);
        var codes = Assert.IsAssignableFrom<IList<string>>(AppPermissions.All);
        Assert.Throws<NotSupportedException>(() => { codes[0] = "test:replacement"; });

        Assert.False(PrincipalPermissions.All is HashSet<string>);
        var all = Assert.IsAssignableFrom<ISet<string>>(PrincipalPermissions.All);
        Assert.Throws<NotSupportedException>(() => all.Add("test:replacement"));
        Assert.Equal(AppPermissions.All.ToArray(), PrincipalPermissions.All.ToArray());
        Assert.False(PrincipalPermissions.All.Contains("USER:LIST"));
    }

    [Fact]
    public async Task 空角色与空菜单共用不可写的空权限集()
    {
        var roles = await PrincipalPermissions.OfRolesAsync(null!, [], CancellationToken.None);
        var menus = await PrincipalPermissions.OfMenusAsync(null!, [], CancellationToken.None);
        Assert.Same(roles, menus);
        Assert.Empty(menus);
        Assert.False(menus is HashSet<string>);
        var empty = Assert.IsAssignableFrom<ISet<string>>(menus);
        Assert.Throws<NotSupportedException>(() => empty.Add("test:replacement"));
    }
}
