using Xunit;
using XsBigData.Api.Features.IndustryScreen;

namespace XsBigData.Api.Tests;

/// <summary>农田图产业白名单守卫测试。</summary>
public class IndustryScreenFarmlandTests
{
    [Theory]
    [InlineData("粮油")]
    [InlineData("蔬菜")]
    [InlineData("茶果")]
    [InlineData("花卉")]
    [InlineData("水产")]
    [InlineData("种业")]
    [InlineData("中药")]
    public void 配置内产业允许访问农田文件(string industry)
    {
        Assert.True(IndustryScreenEndpoints.IsFarmlandIndustry(industry));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(" ")]
    [InlineData("default")]
    [InlineData("未知产业")]
    [InlineData("../secret")]
    [InlineData("..\\..\\secret")]
    [InlineData("C:\\Windows\\secret")]
    [InlineData("/etc/secret")]
    [InlineData("粮油/蔬菜")]
    [InlineData("粮油 ")]
    public void 非法或非配置产业拒绝访问农田文件(string? industry)
    {
        Assert.False(IndustryScreenEndpoints.IsFarmlandIndustry(industry));
    }
}
