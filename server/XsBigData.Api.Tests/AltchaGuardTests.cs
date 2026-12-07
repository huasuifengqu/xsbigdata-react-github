using System.Text.Json;
using Altcha;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;
using Xunit;
using OfficialPow = Altcha.AltchaPow;
using Pow = XsBigData.Api.Infrastructure.Security.AltchaPow;

namespace XsBigData.Api.Tests;

/// <summary>
/// ALTCHA 人机验证语义(2026-11-02 切换到 nkyoa 纯 .NET deterministic 实现):签发形状、
/// 合法 payload 通过、挑战签名一次性(重放拒)、过期拒、跨 secret 拒、伪造解拒、畸形输入拒、
/// 验证失败不入表、过期消费标记清理。合法 payload 由官方库本地解 PoW 组装(等价于 widget 求解),
/// 单次求解约 1s 可接受。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class AltchaGuardTests(ServerFixture fixture)
{
    private const string Secret = "unit-test-hmac-secret";
    private static readonly JsonSerializerOptions WireOptions = new(JsonSerializerDefaults.Web);

    private async Task<bool> VerifyAsync(AltchaGuard guard, string? payload)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        return await guard.VerifyAsync(payload, db, TestContext.Current.CancellationToken);
    }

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
    public async Task 两个验证实例并发提交同一挑战时只有一个成功()
    {
        var guard = new AltchaGuard(Secret);
        var payload = SolvePayload(guard.Issue());

        var results = await Task.WhenAll(VerifyAsync(guard, payload),
            VerifyAsync(new AltchaGuard(Secret), payload));
        Assert.Single(results, result => result);
        Assert.False(await VerifyAsync(new AltchaGuard(Secret), payload));
    }

    [Fact]
    public async Task 过期挑战验证被拒()
    {
        // 同一主密钥派生的密钥对,签名有效但过期:确保拒因是过期而非验签
        var challenge = new Pow(Secret).CreateChallenge(1, 0, 255, DateTimeOffset.UtcNow.AddMinutes(-1));

        Assert.False(await VerifyAsync(new AltchaGuard(Secret), SolvePayload(challenge)));
    }

    [Fact]
    public async Task 跨secret签发的payload被拒()
    {
        var payload = SolvePayload(new AltchaGuard("another-secret").Issue());

        Assert.False(await VerifyAsync(new AltchaGuard(Secret), payload));
    }

    [Fact]
    public async Task 伪造解被拒()
    {
        var guard = new AltchaGuard(Secret);

        Assert.False(await VerifyAsync(guard, ForgedPayload(guard.Issue())));
    }

    [Fact]
    public async Task 畸形输入一律拒绝()
    {
        var guard = new AltchaGuard(Secret);

        Assert.False(await VerifyAsync(guard, null));
        Assert.False(await VerifyAsync(guard, string.Empty));
        Assert.False(await VerifyAsync(guard, "not-base64!!!"));
        Assert.False(await VerifyAsync(guard, Convert.ToBase64String("[]"u8)));
        Assert.False(await VerifyAsync(guard, Convert.ToBase64String("{}"u8)));
    }

    [Fact]
    public async Task 新验证清理过期标记但保留有效标记()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var ct = TestContext.Current.CancellationToken;
        var guard = new AltchaGuard(Secret);
        var payload = SolvePayload(guard.Issue());
        var expired = Guid.NewGuid().ToString("N");
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO auth_altcha_consumptions (challenge_signature, expires_at)
            VALUES ({expired}, CURRENT_TIMESTAMP - INTERVAL '1 minute')
            """, ct);
        Assert.True(await VerifyAsync(guard, payload));
        Assert.False(await db.Database.SqlQuery<bool>($"""
            SELECT EXISTS (SELECT 1 FROM auth_altcha_consumptions WHERE challenge_signature = {expired}) AS "Value"
            """).SingleAsync(ct));
        Assert.False(await VerifyAsync(new AltchaGuard(Secret), payload));
    }
}
