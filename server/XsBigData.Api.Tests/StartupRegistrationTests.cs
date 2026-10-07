using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>应用启动注册顺序契约。</summary>
/// <remarks>
/// 审查修复 2026-10-07 Q-7:装配段自 Program.cs 抽至 Bootstrap/ServiceRegistration.cs 后,
/// 本测试改为跨两文件钉死同一不变量——SecurityHeadersOptions 必须在容器构建前注册:
/// ① 注册调用真实存在于 ServiceRegistration.cs(UseSecurityHeaders 只读容器选项,漏注册即启动崩);
/// ② Program.cs 里装配调用 <c>builder.AddXsBigDataServices()</c> 位于 <c>builder.Build()</c> 之前
///    (注册随装配方法在 Build 前生效,原"注册行 < Build 行"的文本判据等价迁移)。
/// </remarks>
public class StartupRegistrationTests
{
    [Fact]
    public void 安全响应头选项必须在容器构建前注册()
    {
        var registrationSource = File.ReadAllText(ServiceRegistrationPath());
        var registrationIndex = registrationSource.IndexOf(
            "builder.Services.AddOptions<SecurityHeadersOptions>()",
            StringComparison.Ordinal);
        Assert.True(registrationIndex >= 0, "ServiceRegistration.cs 缺少 SecurityHeadersOptions 注册");

        var programSource = File.ReadAllText(ProgramPath());
        var servicesIndex = programSource.IndexOf("builder.AddXsBigDataServices()", StringComparison.Ordinal);
        var buildIndex = programSource.IndexOf("var app = builder.Build();", StringComparison.Ordinal);

        Assert.True(servicesIndex >= 0, "Program.cs 缺少 builder.AddXsBigDataServices() 装配调用");
        Assert.True(buildIndex >= 0, "Program.cs 缺少 builder.Build() 调用");
        Assert.True(servicesIndex < buildIndex,
            "装配调用(builder.AddXsBigDataServices,含 SecurityHeadersOptions 注册)必须在 builder.Build() 前，否则只读 ServiceCollection 会使应用启动失败");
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

    // 审查修复 2026-10-07 Q-7:与 ProgramPath 同款向上回溯定位(测试产物在 bin 深处,源码在仓库内)
    private static string ServiceRegistrationPath()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null)
        {
            var path = Path.Combine(directory.FullName, "server", "XsBigData.Api", "Bootstrap", "ServiceRegistration.cs");
            if (File.Exists(path))
            {
                return path;
            }

            directory = directory.Parent;
        }

        throw new InvalidOperationException("未找到 server/XsBigData.Api/Bootstrap/ServiceRegistration.cs");
    }
}
