using System.Text.RegularExpressions;
using Xunit;
using Xunit.Abstractions;

namespace XsBigData.Api.Tests;

/// <summary>
/// 菜单 F 型按钮种子与权限码注册表的一致性契约(安全审查 L-1,2026-09-10)。
/// 此前双向漂移:screen:view/sensorReading:* 注册了策略却无种子(非 admin 永远拿不到,
/// 授权只能走 admin 兜底,反向放大权限面);workbench:view/monitor:view 播了种却不在注册表
/// (死菜单权限)。本测试以两个源码文件为夹具锁定"种子集合 == AppPermissions.All",
/// 任何一侧单独改动都会在这里红灯——无需数据库,改在源码层 fail。
/// </summary>
public class MenuPermissionConsistencyTests(ITestOutputHelper output)
{
    [Fact]
    public void 按钮种子与权限码注册表_双向一致()
    {
        var (registryCodes, seededCodes) = Extract();

        var unseeded = registryCodes.Except(seededCodes).OrderBy(x => x).ToList();
        var dead = seededCodes.Except(registryCodes).OrderBy(x => x).ToList();

        output.WriteLine($"注册表权限码 {registryCodes.Count} 个;种子按钮码 {seededCodes.Count} 个");
        Assert.True(unseeded.Count == 0,
            "已注册但从未播种的策略码(非 admin 无法经角色管理获得,只能 admin 兜底):" + string.Join("、", unseeded));
        Assert.True(dead.Count == 0,
            "已播种但不在注册表的死权限码(授予无任何效果):" + string.Join("、", dead));
    }

    private static (HashSet<string> Registry, HashSet<string> Seeded) Extract()
    {
        var apiDir = FindApiProjectDir();

        var permissionsSource = File.ReadAllText(Path.Combine(apiDir, "Infrastructure", "AppPermissions.cs"));
        var seederSource = File.ReadAllText(Path.Combine(apiDir, "Infrastructure", "DbSeeder.cs"));

        // 注册表:public const string X = "code";(排除复合策略码与 claim 类型名两个非权限常量)
        var constants = Regex
            .Matches(permissionsSource, @"public const string (?<name>\w+) = ""(?<code>[^""]+)"";")
            .Select(m => (Name: m.Groups["name"].Value, Code: m.Groups["code"].Value))
            .Where(x => x.Name is not ("ClaimType" or "UsernameClaimType"))
            .Select(x => x.Code)
            .Where(code => !code.StartsWith("dropdown:", StringComparison.Ordinal))
            .ToHashSet();

        // 种子:SeedButtonAsync(db, <page>, "module", "名称", "action", ...) → module:action
        var seeded = new HashSet<string>();
        foreach (Match m in Regex.Matches(
            seederSource,
            @"SeedButtonAsync\(db,\s*\w+,\s*""(?<module>[^""]+)""(?<pairs>(?:\s*,\s*""[^""]*"")*)\s*\)"))
        {
            var actions = Regex.Matches(m.Groups["pairs"].Value, @"""(?<v>[^""]+)""")
                .Select(x => x.Groups["v"].Value)
                .ToList();
            // name/action 成对,action 在偶数下标(0 起)
            for (var i = 1; i < actions.Count; i += 2)
            {
                seeded.Add($"{m.Groups["module"].Value}:{actions[i]}");
            }
        }

        return (constants, seeded);
    }

    private static string FindApiProjectDir()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null
               && !File.Exists(Path.Combine(dir.FullName, "XsBigData.Api", "Infrastructure", "AppPermissions.cs")))
        {
            dir = dir.Parent;
        }

        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "XsBigData.Api");
    }
}
