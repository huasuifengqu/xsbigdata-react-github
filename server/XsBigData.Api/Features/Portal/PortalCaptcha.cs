using System.Collections.Concurrent;
using System.Security.Cryptography;
using SkiaSharp;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 图形验证码(拍板 §九-5:后端出图自研,不引第三方验证码服务——园区网络对 Turnstile/hCaptcha
/// 可达性存疑;本地渲染库不在该拍板的射程内)。
/// 审查 L-4:题底改放静态 ConcurrentDictionary——原 IMemoryCache 的"TryGetValue + Remove"两步
/// 非原子,同一验证码的两个并发请求可能都读取成功,违背一次性消费语义;现校验即原子 TryRemove,
/// 两个并发请求最多一个命中。
/// 审查 XS-PERF-03(2026-09-11):原"Count 越阈值才清扫"不是容量上限——洪峰集中在 TTL 内时扫完
/// 无所得,且每次签发都退化为 O(n) 全量枚举。改为:过期清扫移出签发热路径,由后台
/// PortalCaptchaSweeper 周期执行;签发遇容量硬上限直接拒绝,由调用方转"稍后再试"文案。
/// 短时一次性凭据单实例内存即可;将来多实例部署时随会话状态一并换共享存储。
/// R6 复审 M-1(2026-09-28):出图从自研 SVG 改 SkiaSharp 栅格化 PNG——SVG 的 &lt;text&gt; 节点
/// 明文含答案,一段正则即可 100% 提取,反自动化价值趋近于零;位图后答案仅存在于像素,
/// 契约字段 Svg → Image(data:image/png;base64)。
/// </summary>
public sealed class PortalCaptchaService
{
    private static readonly TimeSpan Ttl = TimeSpan.FromMinutes(5);

    /// <summary>题底表(id → 码 + 过期时刻);静态保证跨请求共享,条目只经 TryRemove 原子出表。
    /// internal:一次性消费/TTL/饱和清扫语义由测试直读题底断言(InternalsVisibleTo 已授予测试工程),
    /// 码值本身只经 Issue 出图暴露,放宽可见性不扩大攻击面。</summary>
    internal static readonly ConcurrentDictionary<string, (string Code, DateTimeOffset ExpiresAt)> Challenges = new();

    /// <summary>题底容量硬上限:匿名端点(仅 portal-auth 限流兜底)的内存防线。</summary>
    internal const int MaxEntries = 4096;

    /// <summary>去易混淆字符(0O1lI)的码表。</summary>
    private const string Alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

    private const int CodeLength = 4;

    public sealed record Challenge(string CaptchaId, string Image);

    /// <summary>
    /// 签发新题底;容量饱和(达到硬上限)返回 null,调用方回"稍后再试"。
    /// 2026-09-28(B1):饱和时先做一次过期清扫再试——洪峰集中在 TTL 内时后台 sweeper
    /// 的周期清扫来不及,题底被灌满会让全门户认证面 429;清扫以一次性 O(n) 换可用性,
    /// 正常水位(远低于上限)仍然零清扫。
    /// </summary>
    public Challenge? Issue()
    {
        if (Challenges.Count >= MaxEntries)
        {
            SweepExpired();
            if (Challenges.Count >= MaxEntries)
            {
                return null;
            }
        }

        var code = RandomNumberGenerator.GetString(Alphabet, CodeLength);
        var id = RandomNumberGenerator.GetHexString(32);
        Challenges[id] = (code, DateTimeOffset.UtcNow + Ttl);
        return new Challenge(id, Render(code));
    }

    /// <summary>校验并销毁(一次性,原子);大小写不敏感;过期题底视为无效。</summary>
    public bool Verify(string? captchaId, string? input)
    {
        if (string.IsNullOrWhiteSpace(captchaId) || string.IsNullOrWhiteSpace(input))
        {
            return false;
        }

        // 原子取出即销毁:并发二次提交拿不到条目,一次性消费语义在库层面成立
        if (!Challenges.TryRemove(captchaId, out var entry))
        {
            return false;
        }

        return entry.ExpiresAt > DateTimeOffset.UtcNow
            && string.Equals(input.Trim(), entry.Code, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>清扫已过期题底(枚举快照上逐条条件移除,仍以 TryRemove 为准防误删刚被消费的项)。由后台 sweeper 周期调用。</summary>
    internal static void SweepExpired()
    {
        var now = DateTimeOffset.UtcNow;
        foreach (var (id, entry) in Challenges)
        {
            if (entry.ExpiresAt <= now)
            {
                Challenges.TryRemove(new KeyValuePair<string, (string, DateTimeOffset)>(id, entry));
            }
        }
    }

    /// <summary>
    /// 栅格化出图(SkiaSharp):随机旋转/位移字符 + 干扰曲线,画进位图编码 PNG data URL——
    /// 答案只存在于像素,不再随响应源码可达。字体缺失时回落默认字体(仅影响观感不影响正确性)。
    /// </summary>
    private static string Render(string code)
    {
        const int width = 120;
        const int height = 40;
        using var surface = SKSurface.Create(new SKImageInfo(width, height));
        var canvas = surface.Canvas;
        canvas.Clear(new SKColor(0xF1, 0xF5, 0xF9));

        // 干扰曲线 ×2(随机起伏的三次贝塞尔,沿用原 SVG 构图)
        using (var curvePaint = new SKPaint
               {
                   Color = new SKColor(0x94, 0xA3, 0xB8),
                   StrokeWidth = 1.5f,
                   IsAntialias = true,
                   Style = SKPaintStyle.Stroke,
               })
        {
            for (var i = 0; i < 2; i++)
            {
                using var path = new SKPath();
                path.MoveTo(0, Random.Shared.Next(6, 34));
                path.CubicTo(30, Random.Shared.Next(4, 36), 70, Random.Shared.Next(4, 36), width, Random.Shared.Next(6, 34));
                canvas.DrawPath(path, curvePaint);
            }
        }

        // 字符:随机旋转/位移 + 色板取色;Linux 容器常见无 Consolas,逐级回落等宽/默认
        using var typeface = SKTypeface.FromFamilyName("Consolas", SKFontStyle.Bold)
            ?? SKTypeface.FromFamilyName("Courier New", SKFontStyle.Bold)
            ?? SKTypeface.Default;
        using var font = new SKFont(typeface, 24);
        SKColor[] colors =
        [
            new(0x0F, 0x17, 0x2A),
            new(0x1D, 0x4E, 0xD8),
            new(0xB9, 0x1C, 0x1C),
            new(0x06, 0x5F, 0x46),
            new(0x7C, 0x2D, 0x12),
        ];
        for (var i = 0; i < code.Length; i++)
        {
            var x = 16 + (i * 24) + Random.Shared.Next(-3, 4);
            var y = 27 + Random.Shared.Next(-4, 5);
            using var paint = new SKPaint
            {
                Color = colors[Random.Shared.Next(colors.Length)],
                IsAntialias = true,
            };
            canvas.Save();
            canvas.RotateDegrees(Random.Shared.Next(-25, 26), x, y);
            canvas.DrawText(code[i].ToString(), x, y, font, paint);
            canvas.Restore();
        }

        using var snapshot = surface.Snapshot();
        using var data = snapshot.Encode(SKEncodedImageFormat.Png, 90);
        return $"data:image/png;base64,{Convert.ToBase64String(data.ToArray())}";
    }
}
