using System.Text.RegularExpressions;
using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 前后端权限码契约测试(审查 2026-09-09"契约治理最低限度"第 5 条):
/// 后端 AppPermissions.All(71 项注册表)与前端 web/src/api/perms.ts 的 PERMS
/// 常量集合必须完全相等——任何一侧新增/改名权限码而另一侧未同步,本测试即红。
/// 通过文件正则提取(比换 openapi 自动生成便宜;D-1 的跨目录检出由相对路径回溯解决)。
/// </summary>
public class PermissionContractTests
{
    /// <summary>web 前端 PERMS 常量文件(测试程序集位于 server/XsBigData.Api.Tests/bin/...,
    /// 回溯到仓库根再进 web/src/api/perms.ts)。</summary>
    private static string PermissionsTsPath()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "web", "src", "api", "perms.ts")))
        {
            dir = dir.Parent;
        }

        var found = dir is not null
            ? Path.Combine(dir.FullName, "web", "src", "api", "perms.ts")
            : null;
        Assert.True(found is not null, "未找到 web/src/api/perms.ts——请确认仓库目录结构(web 与 server 同仓)");
        return found!;
    }

    private static HashSet<string> BackendCodes() =>
        AppPermissions.All.ToHashSet();

    private static HashSet<string> FrontendCodes()
    {
        var text = File.ReadAllText(PermissionsTsPath());
        // PERMS 内的权限码形如 'user:list'(单引号),正则全量提取 "module:action" 形态
        return Regex.Matches(text, @"'([a-zA-Z]+:[a-zA-Z]+)'")
            .Select(m => m.Groups[1].Value)
            .ToHashSet();
    }

    [Fact]
    public void Frontend_PERMS_covers_all_backend_permissions()
    {
        var backend = BackendCodes();
        var frontend = FrontendCodes();
        var missing = backend.Except(frontend).OrderBy(x => x).ToList();
        Assert.True(missing.Count == 0, $"前端 PERMS 缺少后端权限码:{string.Join(", ", missing)}");
    }

    [Fact]
    public void Frontend_PERMS_has_no_stale_codes()
    {
        var backend = BackendCodes();
        var frontend = FrontendCodes();
        // 前端 PERMS 不得存在后端未注册的码(改名/删除后前端残留会导致按钮永不显示或误判)
        var stale = frontend.Except(backend).OrderBy(x => x).ToList();
        Assert.True(stale.Count == 0, $"前端 PERMS 存在后端未注册的权限码:{string.Join(", ", stale)}");
    }
}
