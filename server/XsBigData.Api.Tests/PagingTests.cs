using XsBigData.Api.Infrastructure;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>分页入参钳制(P4)与分页载荷记录。</summary>
public class PagingTests
{
    [Fact]
    public void 正常入参原样保留()
    {
        int page = 3, size = 20;
        Paging.Clamp(ref page, ref size);
        Assert.Equal((3, 20), (page, size));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    public void 页码下限钳到1(int page)
    {
        int size = 20;
        Paging.Clamp(ref page, ref size);
        Assert.Equal(1, page);
    }

    [Fact]
    public void 页大小下限钳到1()
    {
        int page = 1, size = 0;
        Paging.Clamp(ref page, ref size);
        Assert.Equal((1, 1), (page, size));
    }

    [Fact]
    public void 页大小超档钳到上限()
    {
        int page = 1, size = 500;
        Paging.Clamp(ref page, ref size);
        Assert.Equal(Paging.DefaultMaxPageSize, size);
    }

    [Fact]
    public void 上限可覆盖()
    {
        int page = 1, size = 80;
        Paging.Clamp(ref page, ref size, maxPageSize: 50);
        Assert.Equal(50, size);
    }

    [Fact]
    public void 载荷记录携带钳制后的页大小()
    {
        var result = new PagedResult<string>(["a", "b"], 12, 50);
        Assert.Equal(2, result.Items.Count);
        Assert.Equal("a", result.Items[0]);
        Assert.Equal(12, result.Total);
        Assert.Equal(50, result.PageSize);
    }
}
