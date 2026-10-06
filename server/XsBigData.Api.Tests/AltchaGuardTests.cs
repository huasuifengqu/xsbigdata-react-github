using System.Text.Json;
using Altcha;
using XsBigData.Api.Infrastructure;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// ALTCHA 人机验证语义(2026-10-04,替代 PortalCaptchaTests):签发形状、合法 payload 通过、
/// nonce 一次性(重放拒)、过期拒、跨 secret 拒、伪造解拒、畸形输入拒、验证失败不入表、
/// 饱和先清扫再拒。合法 payload 由库本地解 PoW 组装(与 ServerFixture.NewAltchaPayloadAsync
/// 同构,单次求解平均 256 次 PBKDF2-5000,单测耗时约 1s 可接受)。
/// </summary>
public class AltchaGuardTests : IDisposable
{
    private const string Secret = "unit-test-hmac-secret";

    /// <summary>nonce 表为进程级静态,用例间互不污染。</summary>
    public AltchaGuardTests() => AltchaGuard.ConsumedNonces.Clear();

    public void Dispose() => AltchaGuard.ConsumedNonces.Clear();

    /// <summary>挑战 → 本地解 PoW → 组 base64 payload(widget 同款组装)。</summary>
    private static string SolvePayload(Challenge challenge)
    {
        var solution = AltchaPow.SolveChallenge(new SolveChallengeOptions { Challenge = challenge });
        return Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(
            new Payload { Challenge = challenge, Solution = solution }, AltchaJson.SerializerOptions));
    }

    [Fact]
    public void 签发返回带签名参数与过期的挑战()
    {
        var challenge = new AltchaGuard(Secret).Issue();

        Assert.NotNull(challenge);
        Assert.Equal("PBKDF2/SHA-256", challenge.Parameters.Algorithm);
        Assert.False(string.IsNullOrEmpty(challenge.Parameters.Nonce));
        Assert.False(string.IsNullOrEmpty(challenge.Parameters.Salt));
        Assert.False(string.IsNullOrEmpty(challenge.Signature));
        Assert.True(challenge.Parameters.ExpiresAt > 0);
    }

    [Fact]
    public void 合法payload验证通过且nonce一次性消费()
    {
        var guard = new AltchaGuard(Secret);
        var payload = SolvePayload(guard.Issue());

        Assert.True(guard.Verify(payload));
        // 重放:同一 payload 二次提交即拒(首次验证已消费 nonce)——每次登录/注册尝试
        // 都必须重新付一次 PoW 成本,这是防爆破价值的来源
        Assert.False(guard.Verify(payload));
    }

    [Fact]
    public void 过期挑战验证被拒()
    {
        var challenge = AltchaPow.CreateChallenge(new CreateChallengeOptions
        {
            Algorithm = "PBKDF2/SHA-256",
            Cost = 5000,
            ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-1),
            HmacSignatureSecret = Secret,
        });
        var payload = SolvePayload(challenge);

        Assert.False(new AltchaGuard(Secret).Verify(payload));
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
        var challenge = guard.Issue();
        // 签名合法但解伪造:counter/derivedKey 与挑战参数不匹配,重派生比对必失败
        var payload = Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(
            new Payload
            {
                Challenge = challenge,
                Solution = new Solution { Counter = 999_999, DerivedKey = "00" },
            },
            AltchaJson.SerializerOptions));

        Assert.False(guard.Verify(payload));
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
        // 失败不消费 nonce:表条目仅在验签通过后产生,无效请求灌不进表
        Assert.Empty(AltchaGuard.ConsumedNonces);
    }

    [Fact]
    public void 饱和先清扫过期条目_清扫后新验证仍通过()
    {
        for (var i = 0; i < AltchaGuard.MaxEntries; i++)
        {
            AltchaGuard.ConsumedNonces[$"stale-{i}"] = DateTimeOffset.UtcNow.AddMinutes(-1);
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
            AltchaGuard.ConsumedNonces[$"live-{i}"] = DateTimeOffset.UtcNow.AddMinutes(5);
        }

        var guard = new AltchaGuard(Secret);
        var payload = SolvePayload(guard.Issue());

        // 全是未过期条目,无从清扫——拒绝即匿名面内存防线(正常水位远不可达)
        Assert.False(guard.Verify(payload));
    }
}
