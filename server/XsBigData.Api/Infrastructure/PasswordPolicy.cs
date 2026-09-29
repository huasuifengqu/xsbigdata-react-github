namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 密码复杂度策略(审查 M-1:API 侧此前仅 MinLength(8),管理员可创建纯数字弱密码)。
/// 与 migrator 侧 Security/PasswordPolicy 同语义,消除两套密码子系统口径漂移;
/// 2026-09-28 攻击面审查 B6:长度提至 10 位并叠加本地静态常见弱口令黑名单
/// (NIST SP 800-63B 长度优先口径,不强制字符类别;黑名单比对统一小写,内网系统不外呼泄露库)。
/// 只作用于新设/重置口令,存量口令不强制改。
/// </summary>
public static class PasswordPolicy
{
    public const int MinLength = 10;

    /// <summary>
    /// 常见弱口令黑名单:纯数字连号/重号、键盘走位、password 变体等高频样本。
    /// 只拦"长度够但人尽皆知"的组合,靠长度+字母数字混排过滤其余弱形态。
    /// </summary>
    private static readonly HashSet<string> CommonPasswords = new(StringComparer.Ordinal)
    {
        "0123456789", "1234567890", "9876543210", "1023456789",
        "1111111111", "0000000000", "1212121212", "1234543210",
        "1472583690", "1593574560", "1231231230", "1233211230",
        "a123456789", "q123456789", "aa12345678", "abc1234567",
        "12345qwert", "1qaz2wsx3edc", "1q2w3e4r5t", "qazwsxedc1",
        "qwertyuiop", "qwertyuiop1", "asdfghjkl;", "zxcvbnm,./", "asdfghjkl1",
        "password1", "password12", "password123", "passw0rd123",
        "p@ssw0rd123", "abcd123456", "abcd1234567", "1234abcd1234",
        "iloveyou123", "5201314520", "123456789q", "qwe1234567",
    };

    public static bool IsValid(string? password) =>
        !string.IsNullOrEmpty(password)
        && password.Length >= MinLength
        && password.Any(char.IsLetter)
        && password.Any(char.IsDigit)
        && !CommonPasswords.Contains(password.ToLowerInvariant());

    public static string Describe() =>
        $"密码至少 {MinLength} 位,须同时包含字母和数字,且不得使用常见弱口令";
}
