using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 口令哈希(Argon2id)单元测试:直调静态类,不碰数据库。类内用例串行(xunit 同类保证),
/// 初始化把全局参数钳到 8192/1 降参档(与集成夹具一致,单次派生毫秒级),
/// 每用例结束恢复生产默认档——哈希串内参数自洽,即使与其他测试类的宿主交错运行,
/// Verify 也按串内参数复算,不因全局档漂移而失真。
/// </summary>
public sealed class PasswordHasherTests : IAsyncLifetime
{
    private const string Password = "XsBig#Argon2id-2026!";

    public ValueTask InitializeAsync()
    {
        PasswordHasher.Configure(memoryKiB: 8192, timeCost: 1);
        return ValueTask.CompletedTask;
    }

    public ValueTask DisposeAsync()
    {
        PasswordHasher.Configure(memoryKiB: 65_536, timeCost: 3);
        return ValueTask.CompletedTask;
    }

    /// <summary>从 PHC 串解析串内 m/t/p(断言辅助)。</summary>
    private static (int MemoryKiB, int TimeCost, int Parallelism) ParseParams(string hash)
    {
        // 形态:$argon2id$v=19$m=,t=,p=$盐$哈希
        var paramSegment = hash.Split('$')[3];
        int? m = null, t = null, p = null;
        foreach (var kv in paramSegment.Split(','))
        {
            var pair = kv.Split('=');
            switch (pair[0])
            {
                case "m": m = int.Parse(pair[1]); break;
                case "t": t = int.Parse(pair[1]); break;
                case "p": p = int.Parse(pair[1]); break;
            }
        }

        return (m!.Value, t!.Value, p!.Value);
    }

    [Fact]
    public void 产验往返_正确口令通过且串形态符合PHC()
    {
        var hash = PasswordHasher.Hash(Password);

        Assert.StartsWith("$argon2id$v=19$", hash);
        var (m, t, p) = ParseParams(hash);
        Assert.Equal(8192, m); // 降参档生效(串内自洽)
        Assert.Equal(1, t);
        Assert.Equal(1, p);
        Assert.True(PasswordHasher.Verify(Password, hash));
    }

    [Fact]
    public void 错误口令不通过()
    {
        var hash = PasswordHasher.Hash(Password);
        Assert.False(PasswordHasher.Verify("错误口令-XsBig#2026", hash));
    }

    [Fact]
    public void 同口令两次哈希_盐随机串不同()
    {
        var first = PasswordHasher.Hash(Password);
        var second = PasswordHasher.Hash(Password);
        Assert.NotEqual(first, second);
        Assert.True(PasswordHasher.Verify(Password, first));
        Assert.True(PasswordHasher.Verify(Password, second));
    }

    [Fact]
    public void 串内参数超护栏_按验证失败处理()
    {
        // 库里一行被篡改成超大 m = 送进来一次 OOM,必须在交给库之前拒掉
        var salt = Convert.ToBase64String(new byte[16]);
        var digest = Convert.ToBase64String(new byte[32]);
        var poison = $"$argon2id$v=19$m=4194304,t=3,p=1${salt}${digest}";
        Assert.False(PasswordHasher.Verify(Password, poison));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    // 旧格式(sm3$ 等非 Argon2id 串)已整体退役:一律按验证失败,不构成格式旁路
    [InlineData("sm3$1000$aaaa$bbbb")]
    [InlineData("$2b$12$abcdefghijklmnopqrstuv")]
    // 结构畸形:缺段/版本错/未知参数键/非数字参数,不能把畸形串交给库去解码
    [InlineData("$argon2id$v=19$m=8192,t=1,p=1$onlysalt")]
    [InlineData("$argon2id$v=18$m=8192,t=1,p=1$YWJjZA$$abcdefgh")]
    [InlineData("$argon2id$v=19$m=8192,tt=1,p=1$YWJjZA$abcdefgh")]
    [InlineData("$argon2id$v=19$m=abc,t=1,p=1$YWJjZA$abcdefgh")]
    [InlineData("$argon2id$v=19$m=8192,t=1,p=9$YWJjZA$abcdefgh")]
    public void 畸形与退役格式哈希_按失败处理不抛(string storedHash)
    {
        // 不抛 = 消费方(登录端点)不会因库里一个坏串变 500
        Assert.False(PasswordHasher.Verify(Password, storedHash));
    }

    [Fact]
    public void 盐段或哈希段非法base64_按失败处理不抛()
    {
        var hash = PasswordHasher.Hash(Password);
        // 盐段替换为非法 base64 字符(结构与护栏合法,base64 解码在库内才失败)
        var parts = hash.Split('$');
        var poisoned = $"$argon2id$v=19${parts[3]}$!!!非法!!!${parts[5]}";
        Assert.False(PasswordHasher.Verify(Password, poisoned));
    }

    [Fact]
    public void Configure钳位_下限与上限()
    {
        PasswordHasher.Configure(memoryKiB: 1024, timeCost: 99);
        var clamped = ParseParams(PasswordHasher.Hash(Password));
        Assert.Equal((8192, 3, 1), clamped); // m 低于下限钳下限,t 高于上限钳上限

        PasswordHasher.Configure(memoryKiB: 0, timeCost: 0);
        var floored = ParseParams(PasswordHasher.Hash(Password));
        Assert.Equal((8192, 1, 1), floored); // 双双钳下限,仍走真实 Argon2 路径

        PasswordHasher.Configure(memoryKiB: 999_999, timeCost: 10);
        var raised = ParseParams(PasswordHasher.Hash(Password));
        Assert.Equal((65_536, 3, 1), raised); // 上限即生产默认档,配置超不上去
    }

    [Fact]
    public void 串内参数自洽_升档后旧串仍可验证()
    {
        PasswordHasher.Configure(memoryKiB: 8192, timeCost: 1);
        var lowParamHash = PasswordHasher.Hash(Password);

        PasswordHasher.Configure(memoryKiB: 65_536, timeCost: 3);
        Assert.True(PasswordHasher.Verify(Password, lowParamHash));
        Assert.False(PasswordHasher.Verify("错误口令-XsBig#2026", lowParamHash));
    }
}
