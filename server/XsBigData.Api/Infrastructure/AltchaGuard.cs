using System.Collections.Concurrent;
using System.Text.Json;
using Altcha;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// ALTCHA 工作量证明验证(2026-10-04 迁移,替代自研图形验证码):签发无服务端状态——
/// 挑战 = KDF 参数 + HMAC 签名,验证时复算派生与验签即可,原题底表/容量上限/后台清扫
/// 整条链路随之消失;仅防重放需要一张"已消费 nonce"小表(官方 Security Recommendations:
/// 已解决挑战一次性,重放即拒)。沿袭拍板 §九-5 的前提——园区网络对 Turnstile/hCaptcha
/// 可达性存疑,ALTCHA 的 PoW 完全本地,无第三方服务依赖。
/// 协议 v2(官方 Altcha 库 1.1.0):PBKDF2/SHA-256 cost 5000,keyPrefix 默认 "00"
/// (随机挑战,求解方平均 256 次派生 ≈ 128 万次迭代,浏览器 worker 数百 ms 无感完成;
/// 服务端验证仅一次重派生,毫秒级)。
/// </summary>
public sealed class AltchaGuard(string hmacSecret)
{
    /// <summary>挑战有效期:签发后 10 分钟内须完成提交(官方推荐 20min-1h 的收敛取值)。</summary>
    private static readonly TimeSpan ChallengeTtl = TimeSpan.FromMinutes(10);

    /// <summary>nonce 防重放表(nonce → 可清理时刻);静态保证跨请求共享,条目只经 TryAdd 原子入表。</summary>
    /// <remarks>internal:一次性消费/饱和清扫语义由测试直读断言(InternalsVisibleTo 已授予测试工程)。</remarks>
    internal static readonly ConcurrentDictionary<string, DateTimeOffset> ConsumedNonces = new();

    /// <summary>防重放表容量硬上限:条目仅在"验签通过"后产生(= 成功验证次数),正常水位极低;
    /// 上限只为匿名面内存防线,对齐原题底表口径。</summary>
    internal const int MaxEntries = 4096;

    /// <summary>表条目保留时长:挑战过期(TTL)再加余量——过期挑战本身已被验签拒掉,
    /// 条目多活几分钟只是让重放拒绝更早发生,无正确性影响。</summary>
    private static readonly TimeSpan RetainAfterTtl = TimeSpan.FromMinutes(15);

    private readonly string hmacSecret = hmacSecret;

    /// <summary>人机验证文案分档·预拦:请求未附 payload——用户还没做人机验证,引导去做。</summary>
    public const string ChallengeRequiredMessage = "请完成人机验证";

    /// <summary>人机验证文案分档·失败:附了 payload 但校验未通过(过期/算错/重放/畸形)——做过但没过,提示重试。</summary>
    public const string ChallengeFailedMessage = "人机验证未通过,请重试";

    /// <summary>按 payload 有无给出分档文案:门户与管理端登录/注册共用,语义口径一致。</summary>
    public static string DescribeFailure(string? payloadBase64) =>
        string.IsNullOrWhiteSpace(payloadBase64) ? ChallengeRequiredMessage : ChallengeFailedMessage;

    /// <summary>
    /// 签发新挑战(无状态:不落任何服务端存储,验证靠 HMAC 复算)。
    /// 序列化须用 <see cref="AltchaJson.SerializerOptions"/>(与 JS canonical 形态对齐)。
    /// </summary>
    public Challenge Issue() => AltchaPow.CreateChallenge(new CreateChallengeOptions
    {
        Algorithm = "PBKDF2/SHA-256",
        Cost = 5000,
        ExpiresAt = DateTimeOffset.UtcNow + ChallengeTtl,
        HmacSignatureSecret = hmacSecret,
    });

    /// <summary>
    /// 验证 widget 提交的 payload(base64(JSON{challenge, solution})):过期 → 挑战签名 →
    /// 解复核(库的验证顺序);通过后以 nonce 做一次性消费——同一 payload 二次提交即拒,
    /// 使每次登录/注册尝试都要重新付一次 PoW 成本(防爆破的价值所在)。
    /// 任何畸形输入一律 false,不向匿名调用方区分失败原因。
    /// </summary>
    public bool Verify(string? payloadBase64)
    {
        if (string.IsNullOrWhiteSpace(payloadBase64))
        {
            return false;
        }

        Payload? payload;
        try
        {
            payload = JsonSerializer.Deserialize<Payload>(
                Convert.FromBase64String(payloadBase64), AltchaJson.SerializerOptions);
        }
        catch (FormatException)
        {
            return false; // 非 base64
        }
        catch (JsonException)
        {
            return false; // 非 JSON 或形状不符
        }

        if (payload?.Challenge is not { } challenge || payload.Solution is null)
        {
            return false;
        }

        VerifySolutionResult result;
        try
        {
            result = AltchaPow.VerifySolution(new VerifySolutionOptions
            {
                Challenge = challenge,
                Solution = payload.Solution,
                HmacSignatureSecret = hmacSecret,
            });
        }
        catch (AltchaException)
        {
            return false; // 收到的参数无法 canonicalize/绑定(伪造或跨版本)
        }

        if (!result.Verified)
        {
            return false;
        }

        // 一次性消费:nonce 被挑战签名覆盖(签发方生成),不可伪造;TryAdd 失败 = 已消费 = 重放
        var nonce = challenge.Parameters.Nonce;
        if (string.IsNullOrEmpty(nonce))
        {
            return false;
        }

        if (ConsumedNonces.Count >= MaxEntries)
        {
            SweepExpired();
            if (ConsumedNonces.Count >= MaxEntries)
            {
                return false; // 表灌满(远超正常水位)时拒绝,匿名面内存防线
            }
        }

        return ConsumedNonces.TryAdd(nonce, DateTimeOffset.UtcNow + RetainAfterTtl);
    }

    /// <summary>清扫过期条目(枚举快照上逐条条件移除)。验证热路径惰性触发,不再需要后台 sweeper。</summary>
    internal static void SweepExpired()
    {
        var now = DateTimeOffset.UtcNow;
        foreach (var (nonce, expiresAt) in ConsumedNonces)
        {
            if (expiresAt <= now)
            {
                ConsumedNonces.TryRemove(new KeyValuePair<string, DateTimeOffset>(nonce, expiresAt));
            }
        }
    }
}
