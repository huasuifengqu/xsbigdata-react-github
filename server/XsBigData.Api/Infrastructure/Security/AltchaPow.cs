using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace XsBigData.Api.Infrastructure.Security;

/// <summary>
/// ALTCHA 工作量证明协议的服务端半边（从 nkyoa 的 Oa.Domain/Security/AltchaPow.cs 移植）：
/// deterministic 模式——铸造时服务端先选定 counter 并完整派生一次密钥，把「密钥前 16 字节」
/// 作为 keyPrefix 公开、完整密钥的 HMAC 作为 keySignature 公开；求解端从 0 起暴力搜索派生密钥
/// 以前缀命中的那个 counter，求解耗时由 counter 上界定参。验证端零 KDF：只做一次挑战参数验签
/// 与一次密钥 HMAC 比对，伪造/乱填的提交在验签一道即被拒。
/// <para>签名的字节口径与客户端 canonicalJSON 严格一致（按键名 ASCII 序、无空白）。</para>
/// <para>客户端仍是官方 altcha-widget（本类不参与前端），仅替换服务端的 KDF/验签实现。</para>
/// </summary>
public sealed class AltchaPow
{
    /// <summary>派生算法标识（altcha 前端按此名分发到 PBKDF2 实现并取 SHA-256 摘要）</summary>
    public const string Algorithm = "PBKDF2/SHA-256";

    /// <summary>派生密钥字节数（前端 AES-GCM 位宽即 keyLength*8）</summary>
    public const int KeyLength = 32;

    /// <summary>公开前缀字节数：altcha 取 keyLength/2——前 16 字节足以唯一钉住目标 counter</summary>
    public const int KeyPrefixLength = KeyLength / 2;

    /// <summary>口令缓冲 = nonce(16B) + counter（big-endian uint32），与前端逐字节一致</summary>
    private const int NonceBytes = 16;

    /// <summary>两把 HMAC 秘书（由注入的主密钥按用途派生：参数验签与密钥验签各一把）</summary>
    private readonly string signatureSecret;
    private readonly string keySignatureSecret;

    public AltchaPow(string hmacSecret)
    {
        if (string.IsNullOrWhiteSpace(hmacSecret))
        {
            throw new ArgumentException("ALTCHA 主密钥不能为空", nameof(hmacSecret));
        }

        signatureSecret = DeriveSecret(hmacSecret, "altcha-parameters-signature");
        keySignatureSecret = DeriveSecret(hmacSecret, "altcha-key-signature");
    }

    private static string DeriveSecret(string masterSecret, string purpose) =>
        Convert.ToHexStringLower(HMACSHA256.HashData(
            Encoding.UTF8.GetBytes(masterSecret), Encoding.UTF8.GetBytes(purpose)));

    /// <summary>内部暴露给兼容性测试：官方 VerifySolution 需用同一把派生密钥验签</summary>
    internal string SignatureSecret => signatureSecret;

    /// <summary>内部暴露给兼容性测试：官方 VerifySolution 需用同一把密钥验签密钥</summary>
    internal string KeySignatureSecret => keySignatureSecret;

    /// <summary>验证码挑战（parameters 键序即签名所用的规范序）</summary>
    public sealed record Challenge(ChallengeParameters Parameters, string Signature);

    /// <summary>altcha challenge.parameters：字段名与前端类型一致（camelCase 由序列化器保证）</summary>
    public sealed record ChallengeParameters(
        string Algorithm,
        int Cost,
        long ExpiresAt,
        int KeyLength,
        string KeyPrefix,
        string KeySignature,
        string Nonce,
        string Salt);

    /// <summary>铸造一枚 deterministic 挑战：cost 为 PBKDF2 迭代数，counter 在 [min,max] 内随机</summary>
    public Challenge CreateChallenge(int cost, int counterMin, int counterMax, DateTimeOffset expiresAt)
    {
        var nonce = RandomNumberGenerator.GetBytes(NonceBytes);
        var salt = RandomNumberGenerator.GetBytes(NonceBytes);
        var counter = RandomNumberGenerator.GetInt32(counterMin, counterMax + 1);
        var key = DeriveKey(nonce, salt, counter, cost);

        var parameters = new ChallengeParameters(
            Algorithm,
            cost,
            expiresAt.ToUnixTimeSeconds(),
            KeyLength,
            Convert.ToHexStringLower(key[..KeyPrefixLength]),
            Convert.ToHexStringLower(Hmac(key, keySignatureSecret)),
            Convert.ToHexStringLower(nonce),
            Convert.ToHexStringLower(salt));
        return new Challenge(parameters, Convert.ToHexStringLower(Hmac(
            Encoding.UTF8.GetBytes(CanonicalJson(parameters)), signatureSecret)));
    }

    /// <summary>验证结果：ChallengeSignature 供消费标记做键——每次铸造唯一，且取自载荷语义
    /// 内容而非外层字节，重序列化（换空白/换键序）绕不过消费</summary>
    public sealed record Verification(bool Verified, string? RejectReason, string? ChallengeSignature);

    /// <summary>验证求解载荷（widget 提交的 base64 JSON）。依次判过期 → 参数验签 → 密钥 HMAC
    /// 比对；任一不符即败，不进入任何计算密集路径。验签通过本身即证明参数出自本进程铸造。</summary>
    public Verification Verify(string payloadBase64, DateTimeOffset now)
    {
        ChallengeParameters? parameters;
        string? signature;
        byte[] derivedKey;
        try
        {
            using var doc = JsonDocument.Parse(Encoding.UTF8.GetString(Convert.FromBase64String(payloadBase64)));
            var root = doc.RootElement;
            parameters = ParseParameters(root.GetProperty("challenge").GetProperty("parameters"));
            signature = root.GetProperty("challenge").GetProperty("signature").GetString();
            // 长度先于转换——畸形输入在进入解析前拒掉，避免异常路径承担判定
            var derivedKeyHex = root.GetProperty("solution").GetProperty("derivedKey").GetString() ?? "";
            if (derivedKeyHex.Length != KeyLength * 2)
            {
                return new Verification(false, "malformed", null);
            }
            derivedKey = Convert.FromHexString(derivedKeyHex);
        }
        catch (Exception ex) when (ex is FormatException or ArgumentException or JsonException or KeyNotFoundException
            or InvalidOperationException)
        {
            return new Verification(false, "malformed", null);
        }

        if (parameters.ExpiresAt < now.ToUnixTimeSeconds())
        {
            return new Verification(false, "expired", null);
        }
        if (!FixedTimeEqualsLowerHex(signature, Convert.ToHexStringLower(Hmac(
                Encoding.UTF8.GetBytes(CanonicalJson(parameters)), signatureSecret))))
        {
            return new Verification(false, "signature", null);
        }
        // keySignature 钉住完整密钥：伪造者只知前 16 字节（keyPrefix 公开），后半 128 位不可猜
        if (!FixedTimeEqualsLowerHex(parameters.KeySignature, Convert.ToHexStringLower(Hmac(
                derivedKey, keySignatureSecret))))
        {
            return new Verification(false, "keySignature", null);
        }
        return new Verification(true, null, signature);
    }

    /// <summary>canonicalJSON 的服务端镜像：参数对象按键名序（ASCII）重建为无空白 JSON</summary>
    internal static string CanonicalJson(ChallengeParameters p)
    {
        using var ms = new MemoryStream();
        using (var w = new Utf8JsonWriter(ms))
        {
            w.WriteStartObject();
            // 键序 = ASCII 升序：algorithm < cost < expiresAt < keyLength < keyPrefix < keySignature < nonce < salt
            w.WritePropertyName("algorithm");
            w.WriteStringValue(p.Algorithm);
            w.WritePropertyName("cost");
            w.WriteNumberValue(p.Cost);
            w.WritePropertyName("expiresAt");
            w.WriteNumberValue(p.ExpiresAt);
            w.WritePropertyName("keyLength");
            w.WriteNumberValue(p.KeyLength);
            w.WritePropertyName("keyPrefix");
            w.WriteStringValue(p.KeyPrefix);
            w.WritePropertyName("keySignature");
            w.WriteStringValue(p.KeySignature);
            w.WritePropertyName("nonce");
            w.WriteStringValue(p.Nonce);
            w.WritePropertyName("salt");
            w.WriteStringValue(p.Salt);
            w.WriteEndObject();
        }
        return Encoding.UTF8.GetString(ms.ToArray());
    }

    /// <summary>从提交 JSON 重建参数（字段缺失/类型不符即拒绝）；多余字段忽略——签名只认八个键</summary>
    private static ChallengeParameters ParseParameters(JsonElement e) => new(
        e.GetProperty("algorithm").GetString() ?? "",
        e.GetProperty("cost").GetInt32(),
        e.GetProperty("expiresAt").GetInt64(),
        e.GetProperty("keyLength").GetInt32(),
        e.GetProperty("keyPrefix").GetString() ?? "",
        e.GetProperty("keySignature").GetString() ?? "",
        e.GetProperty("nonce").GetString() ?? "",
        e.GetProperty("salt").GetString() ?? "");

    /// <summary>PBKDF2-SHA256：与前端 crypto.subtle.deriveKey(PBKDF2) 字节一致
    ///（口令 = nonce || counter_be_uint32，盐 = salt，输出 keyLength 字节）</summary>
    internal static byte[] DeriveKey(byte[] nonce, byte[] salt, int counter, int cost)
    {
        var password = new byte[nonce.Length + sizeof(uint)];
        nonce.AsSpan().CopyTo(password);
        System.Buffers.Binary.BinaryPrimitives.WriteUInt32BigEndian(
            password.AsSpan(nonce.Length), (uint)counter);
        return Rfc2898DeriveBytes.Pbkdf2(password, salt, cost, HashAlgorithmName.SHA256, KeyLength);
    }

    /// <summary>测试侧求解器同款派生入口：按前缀匹配搜索 counter（与前端 solveChallenge 同判定）</summary>
    internal static bool KeyMatchesPrefix(byte[] key, string keyPrefixHex) =>
        key.AsSpan(0, keyPrefixHex.Length / 2).SequenceEqual(Convert.FromHexString(keyPrefixHex));

    private static byte[] Hmac(byte[] data, string secret) =>
        HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), data);

    private static bool FixedTimeEqualsLowerHex(string? a, string b)
    {
        if (a is null || a.Length != b.Length)
        {
            return false;
        }
        return CryptographicOperations.FixedTimeEquals(
            MemoryMarshal.AsBytes(a.AsSpan()), MemoryMarshal.AsBytes(b.AsSpan()));
    }
}
