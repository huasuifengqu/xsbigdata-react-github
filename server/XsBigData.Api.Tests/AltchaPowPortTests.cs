using System.Text;
using System.Text.Json;
using Altcha;
using XsBigData.Api.Infrastructure.Security;
using Xunit;
using OfficialPow = Altcha.AltchaPow;
using Pow = XsBigData.Api.Infrastructure.Security.AltchaPow;

namespace XsBigData.Api.Tests;

/// <summary>
/// 纯 .NET ALTCHA 实现的拒绝档与线格式兼容性（Batch 5a）：
/// malformed → expired → signature → keySignature 的优先级与 nkyoa 移植口径一致；
/// 另用官方 Altcha 库反向验签本实现铸造的挑战，钉住 canonicalJSON / keySignature 的字节兼容。
/// </summary>
public class AltchaPowPortTests
{
    private const string Secret = "altcha-pow-test-secret";
    private static readonly DateTimeOffset Now = new(2026, 11, 2, 12, 0, 0, TimeSpan.Zero);
    private static readonly JsonSerializerOptions WireOptions = new(JsonSerializerDefaults.Web);

    private static string Payload(Pow.Challenge challenge, string derivedKeyHex, string? signature = null) =>
        Convert.ToBase64String(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new
        {
            challenge = new { parameters = challenge.Parameters, signature = signature ?? challenge.Signature },
            solution = new { counter = 0, derivedKey = derivedKeyHex },
        }, WireOptions)));

    /// <summary>铸造一枚低 cost 挑战并求解（counter 在 [0,255] 内必有前缀命中）</summary>
    private static (Pow.Challenge Challenge, string KeyHex) MintSolved(Pow pow, int minutesToLive = 5)
    {
        var challenge = pow.CreateChallenge(1, 0, 255, Now.AddMinutes(minutesToLive));
        var p = challenge.Parameters;
        var nonce = Convert.FromHexString(p.Nonce);
        var salt = Convert.FromHexString(p.Salt);
        for (var counter = 0; counter <= 255; counter++)
        {
            var key = Pow.DeriveKey(nonce, salt, counter, p.Cost);
            if (Pow.KeyMatchesPrefix(key, p.KeyPrefix))
            {
                return (challenge, Convert.ToHexStringLower(key));
            }
        }

        throw new InvalidOperationException("测试求解失败：counter 区间内无前缀命中");
    }

    [Fact]
    public void 畸形载荷一律拒绝()
    {
        var pow = new Pow(Secret);
        Assert.Equal("malformed", pow.Verify("不是 base64!!", Now).RejectReason);

        var (challenge, _) = MintSolved(pow);
        var missingSolution = Convert.ToBase64String(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new
        {
            challenge = new { parameters = challenge.Parameters, signature = challenge.Signature },
        }, WireOptions)));
        Assert.Equal("malformed", pow.Verify(missingSolution, Now).RejectReason);
        Assert.Equal("malformed", pow.Verify(Payload(challenge, "abcd"), Now).RejectReason);
    }

    [Fact]
    public void 过期挑战拒绝()
    {
        var pow = new Pow(Secret);
        var (challenge, key) = MintSolved(pow, minutesToLive: -1);
        Assert.Equal("expired", pow.Verify(Payload(challenge, key), Now).RejectReason);
    }

    [Fact]
    public void 参数被篡改拒绝()
    {
        var pow = new Pow(Secret);
        var (challenge, key) = MintSolved(pow);
        var tampered = challenge.Parameters with { Cost = challenge.Parameters.Cost + 1 };
        var payload = Payload(new Pow.Challenge(tampered, challenge.Signature), key);
        Assert.Equal("signature", pow.Verify(payload, Now).RejectReason);
    }

    [Fact]
    public void 伪造派生密钥拒绝()
    {
        var pow = new Pow(Secret);
        var (challenge, _) = MintSolved(pow);
        var forged = Convert.ToHexStringLower(
            System.Security.Cryptography.RandomNumberGenerator.GetBytes(Pow.KeyLength));
        Assert.Equal("keySignature", pow.Verify(Payload(challenge, forged), Now).RejectReason);
    }

    [Fact]
    public void 合法载荷验证通过且返回外层签名()
    {
        var pow = new Pow(Secret);
        var (challenge, key) = MintSolved(pow);
        var result = pow.Verify(Payload(challenge, key), Now);
        Assert.True(result.Verified);
        Assert.Null(result.RejectReason);
        Assert.Equal(challenge.Signature, result.ChallengeSignature);
    }

    [Fact]
    public void 与官方库线格式兼容()
    {
        var pow = new Pow(Secret);
        var issuedAt = DateTimeOffset.UtcNow;
        var minted = pow.CreateChallenge(1, 0, 255, issuedAt.AddMinutes(5));

        // 本实现的挑战 JSON → 官方库反序列化 → 官方求解器 → 官方验签（双向字节兼容）
        var wire = JsonSerializer.Serialize(minted, WireOptions);
        var official = JsonSerializer.Deserialize<Challenge>(wire, AltchaJson.SerializerOptions)!;
        var solution = OfficialPow.SolveChallenge(new SolveChallengeOptions { Challenge = official });
        var payload = Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(
            new Payload { Challenge = official, Solution = solution }, AltchaJson.SerializerOptions));

        Assert.True(pow.Verify(payload, issuedAt).Verified);

        var officialVerdict = OfficialPow.VerifySolution(new VerifySolutionOptions
        {
            Challenge = official,
            Solution = solution,
            HmacSignatureSecret = pow.SignatureSecret,
            HmacKeySignatureSecret = pow.KeySignatureSecret,
        });
        Assert.True(officialVerdict.Verified,
            $"expired={officialVerdict.Expired}, invalidSignature={officialVerdict.InvalidSignature}, " +
            $"invalidSolution={officialVerdict.InvalidSolution}");
    }
}
