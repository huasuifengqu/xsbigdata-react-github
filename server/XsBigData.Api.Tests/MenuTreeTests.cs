using Xunit;
using XsBigData.Api.Domain.Identity;
using XsBigData.Api.Features.Menus;

namespace XsBigData.Api.Tests;

/// <summary>MenuTree.Build 扁平集合 → 森林的组装规则。</summary>
public class MenuTreeTests
{
    private static Menu Menu(int id, int? parentId, string name, int orderBit) => new()
    {
        Id = id,
        ParentId = parentId,
        Name = name,
        OrderBit = orderBit,
    };

    [Fact]
    public void 多级菜单按父子关系组装为树()
    {
        // Arrange:系统管理(1) → 用户管理(2) → 用户新增按钮(3)
        var menus = new[]
        {
            Menu(1, null, "系统管理", 1),
            Menu(2, 1, "用户管理", 1),
            Menu(3, 2, "用户新增", 1),
        };

        // Act
        var roots = MenuTree.Build(menus);

        // Assert:唯一根,父子链完整
        var root = Assert.Single(roots);
        Assert.Equal("系统管理", root.Name);
        var child = Assert.Single(root.Children);
        Assert.Equal("用户管理", child.Name);
        var button = Assert.Single(child.Children);
        Assert.Equal("用户新增", button.Name);
    }

    [Fact]
    public void 乱序输入仍按OrderBit升序输出()
    {
        // Arrange:故意打乱输入顺序,且父节点 OrderBit 大于子节点
        var menus = new[]
        {
            Menu(2, null, "B菜单", 2),
            Menu(1, null, "A菜单", 1),
            Menu(4, 1, "A-2", 2),
            Menu(3, 1, "A-1", 1),
        };

        // Act
        var roots = MenuTree.Build(menus);

        // Assert:根序 A→B,A 的子序 A-1→A-2
        string[] expectedRoots = ["A菜单", "B菜单"];
        string[] expectedChildren = ["A-1", "A-2"];
        Assert.Equal(expectedRoots, roots.Select(r => r.Name));
        Assert.Equal(expectedChildren, roots[0].Children.Select(c => c.Name));
    }

    [Fact]
    public void 同OrderBit时按Id升序稳定排序()
    {
        // Arrange:两条根菜单 OrderBit 相同
        var menus = new[]
        {
            Menu(7, null, "Id7", 1),
            Menu(5, null, "Id5", 1),
        };

        // Act
        var roots = MenuTree.Build(menus);

        // Assert
        int[] expectedIds = [5, 7];
        Assert.Equal(expectedIds, roots.Select(r => r.Id));
    }

    [Fact]
    public void 父节点缺失或指向不存在菜单时按根处理()
    {
        // Arrange:ParentId=99 在输入中不存在(孤儿节点),不应丢失
        var menus = new[]
        {
            Menu(1, 99, "孤儿", 1),
            Menu(2, null, "根", 2),
        };

        // Act
        var roots = MenuTree.Build(menus);

        // Assert:孤儿不挂到任何父下,直接作为根出现
        int[] expectedIds = [1, 2];
        Assert.Equal(expectedIds, roots.Select(r => r.Id));
    }

    [Fact]
    public void 空集合返回空森林()
    {
        // Arrange/Act
        var roots = MenuTree.Build([]);

        // Assert
        Assert.Empty(roots);
    }
}
