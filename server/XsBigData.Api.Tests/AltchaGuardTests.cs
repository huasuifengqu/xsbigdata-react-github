using System.Text.Json;
using Altcha;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Security;
using Xunit;
using OfficialPow = Altcha.AltchaPow;
using Pow = XsBigData.Api.Infrastructure.Security.AltchaPow;

namespace XsBigData.Api.Tests;

/// <summary>
/// ALTCHA 人机验证语义(2026-11-02 切换到 nkyoa 纯 .NET deterministic 实现):签发形状、
/// 合法 payload 通过、挑战签名一次性(重放拒)、过期拒、跨 secret 拒、伪造解拒、畸形输入拒、
/// 验证失败不入表、饱和先清扫再拒。合法 payload 由官方库本地解 PoW 组装(等价于 widget 求解),
/// 单次求解约 1s 可接受。
/// </summary>
public class AltchaGuardTests : IDisposable
{
    private const string Secret = "unit-test-hmac-secret";
    private static readonly JsonSerializerOptions WireOptions = new(JsonSerializerDefaults.Web);

    /// <summary>已消费表为进程级静态,用例间互不污染。</summary>
    public AltchaGuardTests() => AltchaGuard.ConsumedChallenges.Clear();

    public void Dispose() => AltchaGuard.ConsumedChallenges.Clear();

    /// <summary>把本实现的挑战转成官方线类型(验证 canonicalJSON 兼容),再本地解 PoW。</summary>
    private static Challenge ToOfficial(Pow.Challenge challenge) =>
        JsonSerializer.Deserialize<Challenge>(
            JsonSerializer.Serialize(challenge, WireOptions), AltchaJson.SerializerOptions)!;

    /// <summary>挑战 → 本地解 PoW → 组 base64 payload(widget 同款组装)。</summary>
    private static string SolvePayload(Pow.Challenge challenge)
    {
        var official = ToOfficial(challenge);
        var solution = OfficialPow.SolveChallenge(new SolveChallengeOptions { Challenge = official });
        return Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(
            new Payload { Challenge = official, Solution = solution }, AltchaJson.SerializerOptions));
    }

    /// <summary>签名合法的挑战 + 伪造派生密钥(长度合法,但后半 128 位不可猜)。</summary>
    private static string ForgedPayload(Pow.Challenge challenge)
    {
        var official = ToOfficial(challenge);
        var forgedKey = Convert.ToHexStringLower(
            System.Security.Cryptography.RandomNumberGenerator.GetBytes(Pow.KeyLength));
        return Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(
            new Payload
            {
                Challenge = official,
                Solution = new Solution { Counter = 999_999, DerivedKey = forgedKey },
            },
            AltchaJson.SerializerOptions));
    }

    [Fact]
    public void 签发返回带签名参数与过期的挑战()
    {
        var challenge = new AltchaGuard(Secret).Issue();

        Assert.NotNull(challenge);
        Assert.Equal("PBKDF2/SHA-256", challenge.Parameters.Algorithm);
        Assert.Equal(32, challenge.Parameters.KeyPrefix.Length);
        Assert.False(string.IsNullOrEmpty(challenge.Parameters.KeySignature));
        Assert.False(string.IsNullOrEmpty(challenge.Parameters.Nonce));
        Assert.False(string.IsNullOrEmpty(challenge.Parameters.Salt));
        Assert.False(string.IsNullOrEmpty(challenge.Signature));
        Assert.True(challenge.Parameters.ExpiresAt > 0);
    }

    [Fact]
    public void 合法payload验证通过且挑战签名一次性消费()
    {
        var guard = new AltchaGuard(Secret);
        var payload = SolvePayload(guard.Issue());

        Assert.True(guard.Verify(payload));
        // 重放:同一 payload 二次提交即拒(首次验证已消费挑战签名)——每次登录/注册尝试
        // 都必须重新付一次 PoW 成本,这是防爆破价值的来源
        Assert.False(guard.Verify(payload));
    }

    [Fact]
    public void 过期挑战验证被拒()
    {
        // 同一主密钥派生的密钥对,签名有效但过期:确保拒因是过期而非验签
        var challenge = new Pow(Secret).CreateChallenge(1, 0, 255, DateTimeOffset.UtcNow.AddMinutes(-1));

        Assert.False(new AltchaGuard(Secret).Verify(SolvePayload(challenge)));
    }

    [Fact]
    public void 跨secret签发的payload被拒()
    {
        var payload = SolvePayload(new AltchaGuard("another-secret").Issue());

        Assert.False(new AltchaGuard(Secret).Verify(payload));
    }

    [Fact]
    public void 伪造解被拒()
    {
        var guard = new AltchaGuard(Secret);

        Assert.False(guard.Verify(ForgedPayload(guard.Issue())));
    }

    [Fact]
    public void 畸形输入一律拒绝且不入表()
    {
        var guard = new AltchaGuard(Secret);

        Assert.False(guard.Verify(null));
        Assert.False(guard.Verify(string.Empty));
        Assert.False(guard.Verify("not-base64!!!"));
        Assert.False(guard.Verify(Convert.ToBase64String("[]"u8))); // 合法 base64,非法形状
        Assert.False(guard.Verify(Convert.ToBase64String("{}"u8))); // 缺 challenge/solution
        // 失败不消费:表条目仅在验签通过后产生,无效请求灌不进表
        Assert.Empty(AltchaGuard.ConsumedChallenges);
    }

    [Fact]
    public void 饱和先清扫过期条目_清扫后新验证仍通过()
    {
        for (var i = 0; i < AltchaGuard.MaxEntries; i++)
        {
            AltchaGuard.ConsumedChallenges[$"stale-{i}"] = DateTimeOffset.UtcNow.AddMinutes(-1);
        }

        var guard = new AltchaGuard(Secret);
        var payload = SolvePayload(guard.Issue());

        // 饱和触发惰性清扫(B1 同款),过期条目清空后合法验证照常通过
        Assert.True(guard.Verify(payload));
    }

    [Fact]
    public void 清扫后仍饱和则拒绝()
    {
        for (var i = 0; i < AltchaGuard.MaxEntries; i++)
        {
            AltchaGuard.ConsumedChallenges[$"live-{i}"] = DateTimeOffset.UtcNow.AddMinutes(5);
        }

        var guard = new AltchaGuard(Secret);
        var payload = SolvePayload(guard.Issue());

        // 全是未过期条目,无从清扫——拒绝即匿名面内存防线(正常水位远不可达)
        Assert.False(guard.Verify(payload));
    }
}
