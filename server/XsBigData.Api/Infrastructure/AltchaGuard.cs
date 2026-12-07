using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Infrastructure.Data;
using XsBigData.Api.Infrastructure.Security;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// ALTCHA 工作量证明验证(2026-11-02 从 nkyoa 移植纯 .NET 实现):签发无服务端状态——
/// 挑战 = KDF 参数 + HMAC 签名,验证时只做一次参数验签与一次密钥 HMAC 比对即可
/// (deterministic 模式,验证端零 KDF,不再重派生);仅防重放需要一张"已消费挑战"小表。
/// <para>客户端仍是官方 altcha-widget,协议 v2(PBKDF2/SHA-256):铸造时服务端选定
/// counter 并公开密钥前缀,求解端按前缀暴力搜索,cost 与 counter 区间共同界定浏览器侧成本。</para>
/// <para>沿袭拍板 §九-5 的前提——园区网络对 Turnstile/hCaptcha 可达性存疑,ALTCHA 的 PoW
/// 完全本地,无第三方服务依赖。</para>
/// </summary>
public sealed class AltchaGuard
{
    /// <summary>挑战有效期:签发后 10 分钟内须完成提交(与迁移前取值一致,不改变交互预期)。</summary>
    private static readonly TimeSpan ChallengeTtl = TimeSpan.FromMinutes(10);

    /// <summary>PBKDF2 迭代数(与目标 counter 相乘即浏览器侧求解总量)</summary>
    private const int Cost = 200;

    /// <summary>目标 counter 随机区间下界(含)</summary>
    private const int CounterMin = 2000;

    /// <summary>目标 counter 随机区间上界(含)</summary>
    private const int CounterMax = 12000;

    /// <summary>从消费时刻起保留 15 分钟，覆盖剩余挑战有效期和少量跨宿主时钟偏差。</summary>
    private static readonly TimeSpan ConsumptionRetention = TimeSpan.FromMinutes(15);

    /// <summary>挑战线序列化口径(camelCase,与官方 AltchaJson 输出一致);Batch 6 起不再依赖官方包,
    /// 由本类自带 options,前端官方 widget 的线格式保持不变。</summary>
    public static readonly JsonSerializerOptions WireSerializerOptions = new(JsonSerializerDefaults.Web);

    private readonly AltchaPow pow;
    private long nextSweepUtcTicks;

    public AltchaGuard(string hmacSecret) => pow = new AltchaPow(hmacSecret);

    /// <summary>人机验证文案分档·预拦:请求未附 payload——用户还没做人机验证,引导去做。</summary>
    public const string ChallengeRequiredMessage = "请完成人机验证";

    /// <summary>人机验证文案分档·失败:附了 payload 但校验未通过(过期/算错/重放/畸形)——做过但没过,提示重试。</summary>
    public const string ChallengeFailedMessage = "人机验证未通过,请重试";

    /// <summary>按 payload 有无给出分档文案:门户与管理端登录/注册共用,语义口径一致。</summary>
    public static string DescribeFailure(string? payloadBase64) =>
        string.IsNullOrWhiteSpace(payloadBase64) ? ChallengeRequiredMessage : ChallengeFailedMessage;

    /// <summary>
    /// 签发新挑战(无状态:不落任何服务端存储,验证靠 HMAC 复算)。
    /// 序列化须用 <see cref="WireSerializerOptions"/>(camelCase,与 JS canonical 形态对齐)。
    /// </summary>
    public AltchaPow.Challenge Issue() =>
        pow.CreateChallenge(Cost, CounterMin, CounterMax, DateTimeOffset.UtcNow + ChallengeTtl);

    /// <summary>
    /// 验证 widget 提交的 payload(base64(JSON{challenge, solution})):过期 → 挑战签名 →
    /// 密钥 HMAC 比对;通过后以挑战签名做一次性消费——同一 payload 二次提交即拒,
    /// 使每次登录/注册尝试都要重新付一次 PoW 成本(防爆破的价值所在)。
    /// 任何畸形输入一律 false,不向匿名调用方区分失败原因。
    /// </summary>
    public async Task<bool> VerifyAsync(string? payloadBase64, XsBigDataDbContext db, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(payloadBase64))
        {
            return false;
        }

        var now = DateTimeOffset.UtcNow;
        var verdict = pow.Verify(payloadBase64, now);
        if (!verdict.Verified || verdict.ChallengeSignature is null)
        {
            return false;
        }

        var nextSweep = Interlocked.Read(ref nextSweepUtcTicks);
        if (now.UtcTicks >= nextSweep
            && Interlocked.CompareExchange(ref nextSweepUtcTicks, now.AddMinutes(1).UtcTicks, nextSweep) == nextSweep)
        {
            await db.Database.ExecuteSqlRawAsync("""
                DELETE FROM auth_altcha_consumptions WHERE expires_at <= CURRENT_TIMESTAMP
                """, ct);
        }

        var inserted = await db.Database.ExecuteSqlAsync($"""
            INSERT INTO auth_altcha_consumptions (challenge_signature, expires_at)
            VALUES ({verdict.ChallengeSignature}, CURRENT_TIMESTAMP + {ConsumptionRetention})
            ON CONFLICT (challenge_signature) DO NOTHING
            """, ct);
        return inserted == 1;
    }
}
