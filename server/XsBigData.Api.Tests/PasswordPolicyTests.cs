using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>密码复杂度策略(审查 2026-09-08 D-2:此前零覆盖)。</summary>
public class PasswordPolicyTests
{
    [Theory]
    [InlineData("Abcdef1234")]
    [InlineData("a1b2c3d4e5")]
    public void 满足字母数字与长度_通过(string password)
    {
        Assert.True(PasswordPolicy.IsValid(password));
    }

    [Theory]
    // 长度/字母数字均达标但命中常见弱口令黑名单(2026-09-28 B6)
    [InlineData("password123")]
    [InlineData("1qaz2wsx3edc")]
    [InlineData("qwertyuiop1")]
    public void 命中常见弱口令黑名单_拒绝(string password)
    {
        Assert.False(PasswordPolicy.IsValid(password));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Ab1")]
    [InlineData("12345678")]
    [InlineData("abcdefgh")]
    public void 缺长度或缺字母或缺数字_拒绝(string? password)
    {
        Assert.False(PasswordPolicy.IsValid(password));
    }

    [Fact]
    public void 描述文案与策略一致()
    {
        Assert.Contains("10 位", PasswordPolicy.Describe());
        Assert.Contains("字母", PasswordPolicy.Describe());
        Assert.Contains("数字", PasswordPolicy.Describe());
    }
}
