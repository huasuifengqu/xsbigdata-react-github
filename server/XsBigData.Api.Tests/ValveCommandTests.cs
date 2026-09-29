using Xunit;
using XsBigData.Api.Features.IndustryScreen;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>阀门命令契约与独立授权码测试。</summary>
public class ValveCommandTests
{
    [Theory]
    [InlineData("AC-OPEN", "开启")]
    [InlineData("AC-CLOSE", "关闭")]
    [InlineData("AC-STOP", "停止")]
    public void 命令码转换为审计日志中文名称(string order, string expected)
    {
        Assert.Equal(expected, ValveControlEndpoints.CommandLabel(order));
    }

    [Fact]
    public void 远程控制使用独立权限码并纳入权限注册表()
    {
        Assert.Equal("controller:control", AppPermissions.ControllerControl);
        Assert.Contains(AppPermissions.ControllerControl, AppPermissions.All);
        Assert.NotEqual(AppPermissions.ControllerEdit, AppPermissions.ControllerControl);
    }
}
