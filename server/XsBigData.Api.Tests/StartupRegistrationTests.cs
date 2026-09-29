using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>应用启动注册顺序契约。</summary>
public class StartupRegistrationTests
{
    [Fact]
    public void 安全响应头选项必须在容器构建前注册()
    {
        var source = File.ReadAllText(ProgramPath());
        var registrationIndex = source.IndexOf(
            "builder.Services.AddOptions<SecurityHeadersOptions>()",
            StringComparison.Ordinal);
        var buildIndex = source.IndexOf("var app = builder.Build();", StringComparison.Ordinal);

        Assert.True(registrationIndex >= 0, "Program.cs 缺少 SecurityHeadersOptions 注册");
        Assert.True(buildIndex >= 0, "Program.cs 缺少 builder.Build() 调用");
        Assert.True(registrationIndex < buildIndex,
            "SecurityHeadersOptions 必须在 builder.Build() 前注册，否则只读 ServiceCollection 会使应用启动失败");
    }

    private static string ProgramPath()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null)
        {
            var path = Path.Combine(directory.FullName, "server", "XsBigData.Api", "Program.cs");
            if (File.Exists(path))
            {
                return path;
            }

            directory = directory.Parent;
        }

        throw new InvalidOperationException("未找到 server/XsBigData.Api/Program.cs");
    }
}
