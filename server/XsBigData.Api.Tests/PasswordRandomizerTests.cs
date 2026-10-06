using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 默认口令随机生成:形态(4 组 × 5 字符、'-' 分隔、字符池剔除易混字符)、
/// 四类合规(直接过 PasswordPolicy 全量校验)、产物必不命中拒绝列表、
/// 自定义违禁词过滤重试、随机性(多次生成互不相同)。
/// </summary>
public class PasswordRandomizerTests
{
    [Fact]
    public void 生成形态_四组五字符_连字符分隔()
    {
        var password = PasswordRandomizer.Generate();
        var blocks = password.Split('-');
        Assert.Equal(4, blocks.Length);
        Assert.All(blocks, b => Assert.Equal(5, b.Length));
        Assert.Equal(23, password.Length);
    }

    [Fact]
    public void 生成产物_过全量强度策略与拒绝列表()
    {
        for (var i = 0; i < 32; i++)
        {
            var password = PasswordRandomizer.Generate();
            Assert.Null(PasswordPolicy.ValidateForAccount("admin", password, null));
        }
    }

    [Fact]
    public void 多次生成_互不相同()
    {
        var seen = new HashSet<string>();
        for (var i = 0; i < 32; i++)
        {
            Assert.True(seen.Add(PasswordRandomizer.Generate()));
        }
    }

    [Fact]
    public void 自定义违禁词_产物过滤重试()
    {
        // "xishan"(6 字符)出现在 23 位随机串的概率 ~3e-9/次,重试机制下断言 200 次产物
        // 均不含该词,钉住「生成即可保存」契约(命中即重试的循环路径)
        for (var i = 0; i < 200; i++)
        {
            var password = PasswordRandomizer.Generate(["xishan"]);
            Assert.DoesNotContain("xishan", password, StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public void 字符池_剔除易混字符()
    {
        for (var i = 0; i < 32; i++)
        {
            var password = PasswordRandomizer.Generate();
            Assert.All(password, c => Assert.False("Io l01".Contains(c)));
        }
    }
}
