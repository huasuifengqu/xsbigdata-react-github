namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 密码强度策略:长度 15-128 位(仅可见 ASCII,拒汉字/全角/空白/控制字符),
/// 必须同时包含大写字母、小写字母、数字、特殊字符;另提供「不含登录账号、不与旧密码相同」
/// 的账户级校验,全部设密入口统一经 <see cref="ValidateForAccount"/> 收口。
/// 只作用于新设/重置口令,存量口令不强制改。
/// </summary>
public static class PasswordPolicy
{
    public const int MinLength = 15;

    public const int MaxLength = 128; // 超长密码防 DoS(哈希耗时随长度增长)

    public static bool IsValid(string? password)
    {
        if (string.IsNullOrEmpty(password) || password.Length < MinLength || password.Length > MaxLength)
        {
            return false;
        }

        // ASCII 显式白名单:char.IsUpper/IsDigit 对西里尔字母、全角数字同样返回 true,
        // 可用非常规字符满足策略造成熵错觉;这里仅放行可见 ASCII(32-126)
        if (password.Any(c => c is < ' ' or > '~'))
        {
            return false;
        }

        return password.Any(char.IsUpper)
            && password.Any(char.IsLower)
            && password.Any(char.IsDigit)
            && password.Any(c => !char.IsLetterOrDigit(c));
    }

    /// <summary>
    /// 账户级校验:强度 + 拒绝列表 + 不得包含登录账号 + 不得与旧密码相同
    /// (oldPassword 传 null 表示无旧密码可校验——管理员重置类入口没有可比明文)。
    /// customDenyTokens 为管理员自定义违禁词(<see cref="Features.Settings.PasswordPolicySetting.LoadCustomTokensAsync"/>
    /// 的实时读取结果,词表细节见 <see cref="PasswordDenyList"/>)。
    /// 返回错误文案;null 表示通过。
    /// </summary>
    public static string? ValidateForAccount(string? username, string? password, string? oldPassword,
        IReadOnlyCollection<string>? customDenyTokens = null)
    {
        if (!IsValid(password))
        {
            return Describe();
        }

        // 拒绝列表(NIST 800-63B 口令黑名单):构成合规但可猜的口令在此拦截
        if (PasswordDenyList.IsWeak(password, customDenyTokens))
        {
            return PasswordDenyList.WeakMessage;
        }

        // 不得包含登录账号(忽略大小写);<3 位用户名跳过 contains——门户 2 位登录名下
        // 子串比对几乎必然命中,会显著抬注册摩擦,与词表「≥3 字符才收」哲学对齐
        if (!string.IsNullOrEmpty(username) && username.Length >= 3
            && password!.Contains(username, StringComparison.OrdinalIgnoreCase))
        {
            return "密码不能包含登录账号";
        }

        if (oldPassword is not null && password == oldPassword)
        {
            return "新密码不能与旧密码相同";
        }

        return null;
    }

    /// <summary>策略说明(人类可读文案)。批次 3 起经策略端点下发前端做实时提示;
    /// 只描述规则类别,不回显自定义违禁词内容——词表细节仅管理员可见。</summary>
    public static string Describe() =>
        $"密码长度需为 {MinLength}-{MaxLength} 位(仅限英文大小写字母、数字与半角特殊字符,不得使用汉字等非 ASCII 字符),"
        + "且必须同时包含大写字母、小写字母、数字和特殊字符;"
        + "不得包含常见弱口令词、键盘图案、顺序/重复字符或管理员配置的单位缩写等违禁词。";
}

/// <summary>
/// 策略文案下发信封(密码方案批次 3,决策 13):管理端与门户两个 Describe 端点共用同一
/// 具名 record——契约生成器对 GET 信封要求具名 data,共用即契约单 schema 单守卫,
/// 前端两端共享同一守卫。放在 Infrastructure 紧邻 <see cref="PasswordPolicy.Describe"/>,
/// 避免两端点文件跨 Features 命名空间互相引用。
/// </summary>
public sealed record PasswordPolicyDescription(string Description);
