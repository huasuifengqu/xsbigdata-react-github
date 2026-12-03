using System.Security.Cryptography;
using System.Text;
using XsBigData.Api.Infrastructure.Security;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// ALTCHA 已知答案向量(2026-11 评审):此前测试向量全运行时随机、正例由官方库反喂自研实现,
/// 属"自证"——这里换成外部独立实现(Node crypto)预先算出的常量,钉死 PBKDF2 派生、
/// canonicalJSON 键序与两道 HMAC 的字节口径。外部参照算法:PBKDF2-HMAC-SHA256
/// (password = nonce || counter_be_uint32, salt = salt, iterations = cost, dklen = 32)。
/// </summary>
public class AltchaKnownAnswerTests
{
    private const string Master = "kat-master-secret-0123456789abcdef";
    private const string NonceHex = "000102030405060708090a0b0c0d0e0f";
    private const string SaltHex = "101112131415161718191a1b1c1d1e1f";
    private const int Counter = 1234;
    private const int Cost = 1000;
    private const long ExpiresAt = 1700000000;

    // 以下常量由 Node.js crypto 独立计算(nonce/salt/counter/cost 与上方一致)
    private const string ExpectedDerivedKey = "8ff0e412b7370715b1455e9ee724c35a32ee1c8ae2a5b61eaa94126659332146";
    private const string ExpectedKeyPrefix = "8ff0e412b7370715b1455e9ee724c35a";
    private const string ExpectedKeySignature = "1fb7095a3121a92dba2b814f04ab8390565fb6a81ac811ad85d456dabaac98d8";
    private const string ExpectedSignatureSecret = "33c9b43425aaa7721e275a997187f029bcd9d8e72cb6ba3da5bbc27c47e92ee3";
    private const string ExpectedKeySignatureSecret = "2a2d7fd7df6fcc3b782a4c3c16d57de3b8b0966f47c5d130002f48df268372e3";
    private const string ExpectedCanonicalJson =
        "{\"algorithm\":\"PBKDF2/SHA-256\",\"cost\":1000,\"expiresAt\":1700000000,\"keyLength\":32,"
        + "\"keyPrefix\":\"8ff0e412b7370715b1455e9ee724c35a\","
        + "\"keySignature\":\"1fb7095a3121a92dba2b814f04ab8390565fb6a81ac811ad85d456dabaac98d8\","
        + "\"nonce\":\"000102030405060708090a0b0c0d0e0f\",\"salt\":\"101112131415161718191a1b1c1d1e1f\"}";
    private const string ExpectedSignature = "0bb9d073dd8d70b156ae565df0de5c0d89a2fb5c1553f38594a213bbc5c3d285";

    [Fact]
    public void 固定向量_派生密钥与外部PBKDF2实现一致()
    {
        var key = AltchaPow.DeriveKey(
            Convert.FromHexString(NonceHex), Convert.FromHexString(SaltHex), Counter, Cost);

        Assert.Equal(ExpectedDerivedKey, Convert.ToHexStringLower(key));
    }

    [Fact]
    public void 固定向量_参数规范JSON与签名与外部实现一致()
    {
        var pow = new AltchaPow(Master);
        // 主密钥按用途派生:两把秘书必须与外部 HMAC 计算结果逐字节一致
        Assert.Equal(ExpectedSignatureSecret, pow.SignatureSecret);
        Assert.Equal(ExpectedKeySignatureSecret, pow.KeySignatureSecret);

        var parameters = new AltchaPow.ChallengeParameters(
            AltchaPow.Algorithm, Cost, ExpiresAt, AltchaPow.KeyLength,
            ExpectedKeyPrefix, ExpectedKeySignature, NonceHex, SaltHex);

        var canonical = AltchaPow.CanonicalJson(parameters);
        Assert.Equal(ExpectedCanonicalJson, canonical);

        // 参数签名 = HMAC-SHA256(canonicalJSON, signatureSecret)
        var signature = Convert.ToHexStringLower(HMACSHA256.HashData(
            Encoding.UTF8.GetBytes(ExpectedSignatureSecret), Encoding.UTF8.GetBytes(canonical)));
        Assert.Equal(ExpectedSignature, signature);
    }
}
