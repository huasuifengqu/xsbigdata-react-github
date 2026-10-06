using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 密码拒绝列表:内置词子串匹配(大小写不敏感)、leet 形近折叠两路匹配、重复串/顺序串
/// (含倒序)结构性检测、3 连不拒(不足 4 连)、自定义词命中与 ParseCustomTokens 录入边界、
/// FromStored 还原。
/// </summary>
public class PasswordDenyListTests
{
    [Theory]
    // 原始小写路命中(大小写不敏感、位置无关的子串匹配)
    [InlineData("Harvest#admin2026x")]
    [InlineData("MY-PASSWORD-1")]
    [InlineData("1qaz2wsx")] // 键盘行走靠 qaz/wsx token 命中
    public void 内置词子串命中_弱(string password)
    {
        Assert.True(PasswordDenyList.IsWeak(password));
    }

    [Theory]
    // leet 形近折叠路命中:Adm1n→admin、P@SS→pass、5unshine→sunshine
    [InlineData("Adm1n#OrchardField")]
    [InlineData("P@SS-Orchard-2026")]
    [InlineData("5unshine#Orchard2026")]
    public void leet形近折叠命中_弱(string password)
    {
        Assert.True(PasswordDenyList.IsWeak(password));
    }

    [Theory]
    [InlineData("Harvest#aaaaXishan2026")] // 同字符 ≥4 连
    [InlineData("Orchard!!!!Plough2026")]   // 符号同样计
    public void 重复串_弱(string password)
    {
        Assert.True(PasswordDenyList.IsWeak(password));
    }

    [Theory]
    [InlineData("Harvest#abcdXishan2026")]  // 正序码点连续
    [InlineData("Harvest#4321Xishan2026")]  // 倒序数字
    [InlineData("Harvest#dcbaXishan2026")]  // 倒序字母
    public void 顺序串含倒序_弱(string password)
    {
        Assert.True(PasswordDenyList.IsWeak(password));
    }

    [Theory]
    // 3 连不足 4 连不拒;合规样本不拒
    [InlineData("Harvest#aaabXishan2026")]
    [InlineData("Harvest#abcXishan2026")]
    [InlineData("Harvest#Xishan2026")]
    [InlineData("Orchard#Plough2026")]
    public void 三连与合规样本_不弱(string password)
    {
        Assert.False(PasswordDenyList.IsWeak(password));
    }

    [Fact]
    public void 自定义词命中_弱_大小写归一()
    {
        Assert.True(PasswordDenyList.IsWeak("Harvest#Xishan2026", ["xishan"]));
        // leet 折叠路同样对自定义词生效:x1shan → xishan
        Assert.True(PasswordDenyList.IsWeak("Harvest#x1shan2026x", ["xishan"]));
        // 空串 token 与未命中词不影响判定
        Assert.False(PasswordDenyList.IsWeak("Harvest#Xishan2026", ["", "无关词"]));
    }

    [Fact]
    public void 空值_不弱_交由构成策略先行拦截()
    {
        Assert.False(PasswordDenyList.IsWeak(null));
        Assert.False(PasswordDenyList.IsWeak(string.Empty));
    }

    [Fact]
    public void ParseCustomTokens_空输入_通过且词表为空()
    {
        Assert.Null(PasswordDenyList.ParseCustomTokens(null, out var none));
        Assert.Empty(none);
        Assert.Null(PasswordDenyList.ParseCustomTokens("  \n \n", out var blank));
        Assert.Empty(blank);
    }

    [Fact]
    public void ParseCustomTokens_多行解析_小写归一_重复与空行静默去除()
    {
        var error = PasswordDenyList.ParseCustomTokens("Lychee\nXISHAN\n\n  xishan  \n", out var tokens);
        Assert.Null(error);
        var list = Assert.IsType<List<string>>(tokens);
        Assert.Equal(["lychee", "xishan"], list);
    }

    [Fact]
    public void ParseCustomTokens_长度越界_拒绝()
    {
        var shortError = PasswordDenyList.ParseCustomTokens("ab", out _);
        Assert.Equal("违禁词「ab」长度须为 3-32 个字符", shortError);

        var longError = PasswordDenyList.ParseCustomTokens(new string('a', 33), out _);
        Assert.Equal("违禁词「aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa」长度须为 3-32 个字符", longError);
    }

    [Fact]
    public void ParseCustomTokens_含汉字或空格_拒绝()
    {
        Assert.Equal("违禁词「农业集团」只能包含英文、数字与半角符号(不含空格与汉字)",
            PasswordDenyList.ParseCustomTokens("农业集团", out _));
        Assert.Equal("违禁词「with space」只能包含英文、数字与半角符号(不含空格与汉字)",
            PasswordDenyList.ParseCustomTokens("with space", out _));
    }

    [Fact]
    public void ParseCustomTokens_超过两百上限_拒绝()
    {
        var lines = string.Join('\n', Enumerable.Range(0, 201).Select(i => $"tok{i:000}"));
        Assert.Equal("自定义违禁词最多 200 个", PasswordDenyList.ParseCustomTokens(lines, out _));
    }

    [Fact]
    public void FromStored_还原多行_空值返回空集()
    {
        Assert.Empty(PasswordDenyList.FromStored(null));
        Assert.Empty(PasswordDenyList.FromStored("  "));
        Assert.Equal(["xishan", "lychee"], PasswordDenyList.FromStored("xishan\nlychee"));
    }
}
