using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>密码强度策略(15 位四类 + ASCII 白名单 + 账户级校验)。合法样本与
/// ServerFixture.AdminPassword 同串,避开词表/leet 折叠/重复顺序串,可直接过全量校验。</summary>
public class PasswordPolicyTests
{
    /// <summary>15 位四类合规基线样本(不在词表、无重复/顺序串、不含常见登录名)。</summary>
    private const string Strong = "Harvest#Xishan2026";

    [Theory]
    [InlineData("Harvest#Xishan2026")]
    [InlineData("Orchard#Plough2026")]
    public void 满足十五位四类_通过(string password)
    {
        Assert.True(PasswordPolicy.IsValid(password));
    }

    [Fact]
    public void 十五位下限_十四位拒十五位过()
    {
        Assert.False(PasswordPolicy.IsValid("Harvest#Xishan"));
        Assert.True(PasswordPolicy.IsValid(Strong));
    }

    [Fact]
    public void 一百二十八位上限_超限拒_恰好放行()
    {
        Assert.True(PasswordPolicy.IsValid("Aa1!" + new string('b', 124))); // 128 位,四类齐备
        Assert.False(PasswordPolicy.IsValid("Aa1!" + new string('b', 125))); // 129 位
    }

    [Theory]
    // 缺大写/缺小写/缺数字/缺特殊,长度类别单独击穿
    [InlineData("harvest#orchard2026")]
    [InlineData("HARVEST#ORCHARD2026")]
    [InlineData("HarvestXishanOrchard")]
    [InlineData("HarvestXishan2026")]
    public void 四类字符缺一不可_拒绝(string password)
    {
        Assert.False(PasswordPolicy.IsValid(password));
    }

    [Theory]
    // 汉字/全角数字/控制字符击穿 ASCII 可见白名单;空格属 ASCII 32 在白名单内(计入特殊字符)
    [InlineData("Harvest#Xishan2026稻田")]
    [InlineData("Harvest#Xishan202６")]
    [InlineData("Harvest#Xishan2026\t")]
    public void 非ASCII字符_拒绝(string password)
    {
        Assert.False(PasswordPolicy.IsValid(password));
    }

    [Fact]
    public void 半角空格在白名单内_计入特殊字符_放行()
    {
        Assert.True(PasswordPolicy.IsValid("Harvest Xishan2026!"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Ab1")]
    public void 空值与过短_拒绝(string? password)
    {
        Assert.False(PasswordPolicy.IsValid(password));
    }

    [Fact]
    public void 账户级校验_合规口令_通过()
    {
        Assert.Null(PasswordPolicy.ValidateForAccount("admin", Strong, null));
    }

    [Fact]
    public void 账户级校验_命中内置词_拒绝()
    {
        Assert.Equal(
            PasswordDenyList.WeakMessage,
            PasswordPolicy.ValidateForAccount(null, "PasswordHarvest#2026", null));
    }

    [Fact]
    public void 账户级校验_leet形近折叠命中_拒绝()
    {
        Assert.Equal(
            PasswordDenyList.WeakMessage,
            PasswordPolicy.ValidateForAccount(null, "Adm1n#OrchardField", null));
    }

    [Fact]
    public void 账户级校验_重复串与顺序串_拒绝()
    {
        Assert.Equal(PasswordDenyList.WeakMessage,
            PasswordPolicy.ValidateForAccount(null, "Harvest#aaaaXishan2026", null));
        Assert.Equal(PasswordDenyList.WeakMessage,
            PasswordPolicy.ValidateForAccount(null, "Harvest#abcdXishan2026", null));
        // 倒序同样命中顺序串检测
        Assert.Equal(PasswordDenyList.WeakMessage,
            PasswordPolicy.ValidateForAccount(null, "Harvest#dcbaXishan2026", null));
    }

    [Fact]
    public void 账户级校验_含登录账号_拒绝()
    {
        // 样本本身不得含词表词(校验顺序 IsValid→IsWeak→username):orchardkeeper 无词表子串
        Assert.Equal("密码不能包含登录账号",
            PasswordPolicy.ValidateForAccount("orchardkeeper", "Harvest#OrchardKeeper2026", null));
    }

    [Fact]
    public void 账户级校验_短于三位的用户名_跳过包含比对()
    {
        // 2 位用户名的 contains 几乎必然命中(门户 2 位登录名),按决策跳过该检查
        Assert.Null(PasswordPolicy.ValidateForAccount("ab", "Harvest#abXishan2026", null));
    }

    [Fact]
    public void 账户级校验_与旧密码相同_拒绝_传null跳过()
    {
        Assert.Equal("新密码不能与旧密码相同",
            PasswordPolicy.ValidateForAccount("admin", Strong, Strong));
        // 管理员重置类入口无旧明文可比(null),不触发该分支
        Assert.Null(PasswordPolicy.ValidateForAccount("admin", Strong, null));
    }

    [Fact]
    public void 账户级校验_自定义违禁词命中_拒绝()
    {
        Assert.Equal(PasswordDenyList.WeakMessage,
            PasswordPolicy.ValidateForAccount(null, Strong, null, ["xishan"]));
        Assert.Null(PasswordPolicy.ValidateForAccount(null, Strong, null, ["无关词"]));
    }

    [Fact]
    public void 描述文案与策略一致()
    {
        var describe = PasswordPolicy.Describe();
        Assert.Contains("15-128 位", describe);
        Assert.Contains("大写字母", describe);
        Assert.Contains("小写字母", describe);
        Assert.Contains("数字", describe);
        Assert.Contains("特殊字符", describe);
        Assert.Contains("非 ASCII", describe);
    }
}
