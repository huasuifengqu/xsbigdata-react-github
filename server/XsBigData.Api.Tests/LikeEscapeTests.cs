using XsBigData.Api.Infrastructure;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>LIKE 关键字转义统一口径(S7):转义 \ % _ 三字符,配合 ESCAPE '\' 使用。</summary>
public class LikeEscapeTests
{
    [Theory]
    [InlineData("plain", "plain")]
    [InlineData("100%", @"100\%")]
    [InlineData("under_score", @"under\_score")]
    [InlineData(@"back\slash", @"back\\slash")]
    [InlineData(@"%\_全部", @"\%\\\_全部")]
    public void 转义通配符三字符(string keyword, string expected)
    {
        Assert.Equal(expected, LikeEscape.Escape(keyword));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void 空白关键字返回null表示不过滤(string? keyword)
    {
        Assert.Null(LikeEscape.ContainsPattern(keyword));
    }

    [Fact]
    public void 正常关键字包裹为模糊匹配形态()
    {
        Assert.Equal("%张三%", LikeEscape.ContainsPattern("张三"));
    }

    [Fact]
    public void 关键字先修剪再转义()
    {
        Assert.Equal(@"%a\_b%", LikeEscape.ContainsPattern("  a_b  "));
    }
}
