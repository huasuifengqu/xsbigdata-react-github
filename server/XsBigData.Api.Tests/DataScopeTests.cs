using System.Linq.Expressions;
using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 按基地数据范围语义矩阵测试(改造计划阶段六;权威语义见 DataScope.ToPredicate)。
/// 纯表达式求值,不依赖数据库:谓词编译成委托后对代理实体断言。
/// </summary>
public class DataScopeTests
{
    /// <summary>归属链代理实体:Dev!.BaseId 模拟"传感器 → 通讯设备 → 基地"的可空导航链。</summary>
    public sealed class Row
    {
        public int Id { get; set; }

        public int BaseId { get; set; }

        public Dev? Device { get; set; }

        public sealed class Dev
        {
            public int BaseId { get; set; }
        }
    }

    private static Row ViaDevice(int baseId) => new() { Id = baseId, Device = new Row.Dev { BaseId = baseId } };

    /// <summary>与台账接入一致的 BasePath 形态:顶层显式 (int?) 转换的非空 int 归属字段。</summary>
    private static Expression<Func<Row, int?>> BasePath() => r => (int?)r.Device!.BaseId;

    private static Func<Row, bool> Compiled(Expression<Func<Row, bool>> predicate) => predicate.Compile();

    private static IReadOnlySet<int> SetOf(params int[] ids) => ids.ToHashSet();

    [Fact]
    public void 全域用户未选基地_不加过滤()
    {
        var scope = new DataScope(1, true, SetOf(), null);
        Assert.Null(scope.ToPredicate(BasePath()));
    }

    [Fact]
    public void 全域用户选中基地_只看当前基地()
    {
        var scope = new DataScope(1, true, SetOf(), 2);
        var pred = Compiled(scope.ToPredicate(BasePath())!);
        Assert.True(pred(ViaDevice(2)));
        Assert.False(pred(ViaDevice(3)));
        // 导航未挂(导航为 null)的情形由 SQL NULL 比较语义兜底(NULL = 2 为 false),
        // 编译委托不模拟 SQL 语义,不在本测试覆盖范围
    }

    [Fact]
    public void 非全域用户无任何关联_结果为空集而非全量()
    {
        var scope = new DataScope(1, false, SetOf(), null);
        var pred = Compiled(scope.ToPredicate(BasePath())!);
        Assert.False(pred(ViaDevice(1)));
        Assert.False(pred(ViaDevice(2)));
    }

    [Fact]
    public void 非全域用户未选基地_可见关联集并集()
    {
        var scope = new DataScope(1, false, SetOf(2, 5), null);
        var pred = Compiled(scope.ToPredicate(BasePath())!);
        Assert.True(pred(ViaDevice(2)));
        Assert.True(pred(ViaDevice(5)));
        Assert.False(pred(ViaDevice(3)));
    }

    [Fact]
    public void 非全域用户选中基地_收窄到单基地()
    {
        var scope = new DataScope(1, false, SetOf(2, 5), 5);
        var pred = Compiled(scope.ToPredicate(BasePath())!);
        Assert.True(pred(ViaDevice(5)));
        Assert.False(pred(ViaDevice(2)));
    }

    [Fact]
    public void 直取非空归属字段的表达式_剥离转换后同样可翻译()
    {
        // comm/dvr 形态:c => (int?)c.BaseId
        Expression<Func<Row, int?>> basePath = r => (int?)r.BaseId;
        var scope = new DataScope(1, false, SetOf(4), null);
        var pred = Compiled(scope.ToPredicate(basePath)!);
        Assert.True(pred(new Row { BaseId = 4 }));
        Assert.False(pred(new Row { BaseId = 1 }));
    }

    [Fact]
    public void 未认证范围_拒绝一切()
    {
        var pred = Compiled(DataScope.DenyAll.ToPredicate(BasePath())!);
        Assert.False(pred(ViaDevice(1)));
        Assert.False(DataScope.DenyAll.CanWrite(1));
    }

    [Fact]
    public void 当前基地claim_非法或不在可选集时回落null_合法时原样返回()
    {
        var selectable = SetOf(2, 3);
        Assert.Null(DataScope.ParseCurrentBaseClaim(null, selectable));
        Assert.Null(DataScope.ParseCurrentBaseClaim("abc", selectable));
        Assert.Null(DataScope.ParseCurrentBaseClaim("9", selectable)); // 不在可选集(被移除关联/已禁用)
        Assert.Equal(2, DataScope.ParseCurrentBaseClaim("2", selectable));
    }

    [Fact]
    public void 写操作目标校验_全域不受限_非全域仅限关联集_归属解析不出不可写()
    {
        var scopeAll = new DataScope(1, true, SetOf(), null);
        Assert.True(scopeAll.CanWrite(9));
        Assert.True(scopeAll.CanWrite(null));

        var scoped = new DataScope(1, false, SetOf(2), null);
        Assert.True(scoped.CanWrite(2));
        Assert.False(scoped.CanWrite(3));
        // 直连设备等归属解析不出(null)的目标,对非全域等同不可写——否则可造出自己看不见的资源
        Assert.False(scoped.CanWrite(null));
    }
}
