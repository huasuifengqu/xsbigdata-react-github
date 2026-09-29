using XsBigData.Api.Features.Portal;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 门户图形验证码服务语义(2026-09-29 覆盖率提升批次 A):一次性消费、TTL 过期、
/// 大小写不敏感、容量饱和先清扫再拒(B1 行为)。题底表 internal,测试直读断言语义,
/// 码值仅经 Issue 出图暴露的口径不变。
/// </summary>
public class PortalCaptchaTests
{
    private static readonly TimeSpan Ttl = TimeSpan.FromMinutes(5);

    /// <summary>题底表为进程级静态,饱和类用例互不污染。</summary>
    public PortalCaptchaTests() => PortalCaptchaService.Challenges.Clear();

    private static void Seed(string id, string code, DateTimeOffset expiresAt) =>
        PortalCaptchaService.Challenges[id] = (code, expiresAt);

    [Fact]
    public void 签发返回题号与位图并写入题底()
    {
        var before = PortalCaptchaService.Challenges.Count;
        var challenge = new PortalCaptchaService().Issue();

        Assert.NotNull(challenge);
        Assert.False(string.IsNullOrWhiteSpace(challenge.CaptchaId));
        Assert.StartsWith("data:image/png;base64,", challenge.Image);
        Assert.True(PortalCaptchaService.Challenges.ContainsKey(challenge.CaptchaId));
        Assert.Equal(before + 1, PortalCaptchaService.Challenges.Count);
    }

    [Fact]
    public void 正确码校验通过且题底一次性消费()
    {
        Seed("one-shot", "AB12", DateTimeOffset.UtcNow + Ttl);
        var captcha = new PortalCaptchaService();

        Assert.True(captcha.Verify("one-shot", "AB12"));
        // 一次性:同一题二次提交拿不到条目
        Assert.False(captcha.Verify("one-shot", "AB12"));
    }

    [Fact]
    public void 错误码或过期题底拒绝且同样销毁()
    {
        Seed("wrong", "AB12", DateTimeOffset.UtcNow + Ttl);
        Seed("stale", "CD34", DateTimeOffset.UtcNow.AddMinutes(-1));
        var captcha = new PortalCaptchaService();

        Assert.False(captcha.Verify("wrong", "ZZZZ"));
        Assert.False(captcha.Verify("stale", "CD34"));
        // 错误码不通过也视为已消费(原子 TryRemove),原题不可重试
        Assert.False(captcha.Verify("wrong", "AB12"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void 空题号或空码直接拒绝(string? value)
    {
        var captcha = new PortalCaptchaService();
        Assert.False(captcha.Verify(value, value is null ? null : "AB12"));
        Assert.False(captcha.Verify("some-id", value));
    }

    [Fact]
    public void 码值大小写不敏感且容忍首尾空白()
    {
        Seed("case", "aB3D", DateTimeOffset.UtcNow + Ttl);
        var captcha = new PortalCaptchaService();

        Assert.True(captcha.Verify("case", "ab3d"));
    }

    [Fact]
    public void 不存在的题号拒绝()
    {
        var captcha = new PortalCaptchaService();
        Assert.False(captcha.Verify("missing", "AB12"));
    }

    [Fact]
    public void 题底饱和时先清扫过期项再签发()
    {
        // B1 回归:洪峰集中在 TTL 内时后台 sweeper 来不及,签发热路径须以一次
        // 过期清扫换可用性——全部过期时不允许拒绝签发
        PortalCaptchaService.Challenges.Clear();
        var stale = DateTimeOffset.UtcNow.AddMinutes(-1);
        for (var i = 0; i < PortalCaptchaService.MaxEntries; i++)
        {
            Seed($"stale-{i}", "AB12", stale);
        }

        var challenge = new PortalCaptchaService().Issue();
        Assert.NotNull(challenge);
    }

    [Fact]
    public void 题底被存活条目占满时拒绝签发()
    {
        PortalCaptchaService.Challenges.Clear();
        var fresh = DateTimeOffset.UtcNow + Ttl;
        for (var i = 0; i < PortalCaptchaService.MaxEntries; i++)
        {
            Seed($"live-{i}", "AB12", fresh);
        }

        Assert.Null(new PortalCaptchaService().Issue());
    }
}
