using XsBigData.Api.Infrastructure;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 门户上传根解析与启动迁移判定(H-2):ResolveRoot 收敛"配置覆盖 → ContentRootPath/portal-files
/// 缺省"的统一口径;ShouldMigrateLegacyRoot 只在"旧目录有内容且新根不存在/为空"时放行,
/// 避免启动搬移吞掉新根里已有的用户数据。判定依赖目录真实形态,统一在临时目录里搭设后验证。
/// </summary>
public class PortalFilesPathTests : IDisposable
{
    /// <summary>每用例独立的临时根,Dispose 时整体清理。</summary>
    private readonly string tempDir = Directory.CreateTempSubdirectory("portal-files-").FullName;

    public void Dispose() => Directory.Delete(tempDir, recursive: true);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void 未配置或空白时缺省落ContentRoot下的portal_files(string? configured)
    {
        Assert.Equal(
            Path.Combine(@"C:\app", "portal-files"),
            PortalFilesPath.ResolveRoot(configured, @"C:\app"));
    }

    [Fact]
    public void 已配置时按配置展开为绝对路径()
    {
        Assert.Equal(
            Path.GetFullPath("data/uploads"),
            PortalFilesPath.ResolveRoot("data/uploads", @"C:\app"));
    }

    [Fact]
    public void 旧目录不存在或为空时判定不迁移()
    {
        // 旧目录不存在:全新部署,无历史数据可搬
        Assert.False(PortalFilesPath.ShouldMigrateLegacyRoot(
            Path.Combine(tempDir, "missing"), Path.Combine(tempDir, "new")));

        // 旧目录存在但空壳:上次迁移已搬空,无内容可搬
        var legacy = Directory.CreateDirectory(Path.Combine(tempDir, "legacy-empty")).FullName;
        Assert.False(PortalFilesPath.ShouldMigrateLegacyRoot(
            legacy, Path.Combine(tempDir, "new")));
    }

    [Fact]
    public void 旧目录有内容且新根不存在或为空时判定迁移()
    {
        var legacy = Directory.CreateDirectory(Path.Combine(tempDir, "legacy")).FullName;
        File.WriteAllText(Path.Combine(legacy, "a.jpg"), "x");

        // 新根不存在:Directory.Move 可整体搬移
        Assert.True(PortalFilesPath.ShouldMigrateLegacyRoot(
            legacy, Path.Combine(tempDir, "new")));

        // 新根为空目录:Program.cs 迁移段先摘空壳再 Move
        var emptyNew = Directory.CreateDirectory(Path.Combine(tempDir, "new")).FullName;
        Assert.True(PortalFilesPath.ShouldMigrateLegacyRoot(legacy, emptyNew));
    }

    [Fact]
    public void 新根已有内容时判定不迁移以免覆盖()
    {
        var legacy = Directory.CreateDirectory(Path.Combine(tempDir, "legacy2")).FullName;
        File.WriteAllText(Path.Combine(legacy, "a.jpg"), "x");
        var newRoot = Directory.CreateDirectory(Path.Combine(tempDir, "new2")).FullName;
        File.WriteAllText(Path.Combine(newRoot, "b.jpg"), "y");

        Assert.False(PortalFilesPath.ShouldMigrateLegacyRoot(legacy, newRoot));
    }
}
