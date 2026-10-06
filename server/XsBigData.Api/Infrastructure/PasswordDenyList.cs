namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 密码拒绝列表(NIST 800-63B 口令黑名单建议):拦截"满足构成规则但可猜"的口令——
/// 归一化(小写 + leet 形近折叠)后做子串匹配,另加顺序串/重复串两条结构性检测。
/// 内置词表为通用弱口令快照;单位缩写等组织专名由管理员在密码策略中自定义维护
/// (<see cref="ParseCustomTokens"/>,存 SystemSetting 键 security.password.custom_deny_tokens),
/// 不进代码——保证项目跨单位部署普适。
/// 仅收录 ≥3 字符 token(更短的子串匹配会误杀随机串),年份不单列(命中其他 token 已足够判弱,
/// 单独年份误杀带年份的随机口令)。设密路径专用(登录路径零开销)。
/// </summary>
public static class PasswordDenyList
{
    /// <summary>拒绝文案(ValidateForAccount 与密码策略保存端点共用)</summary>
    public const string WeakMessage =
        "密码包含易被猜测的内容(常见词、键盘图案、顺序/重复字符或单位缩写),请改用多个无关联单词组合的口令";

    /// <summary>自定义违禁词的录入规则:单词长度 3-32、仅可见 ASCII、总数上限(防词表膨胀拖慢设密路径)</summary>
    public const int CustomMinLength = 3;
    public const int CustomMaxLength = 32;
    public const int CustomMaxCount = 200;

    /// <summary>leet 形近折叠:只折叠字形对得上的常见替换(@/4→a、1/!/|→i、0→o、5/$→s、3→e、
    /// 8→b、6/9→g、7/+→t、#→h),2 这类对应不稳的字符不折叠,避免过度折叠误杀随机口令</summary>
    private static char Fold(char c) => c switch
    {
        '@' or '4' => 'a',
        '8' => 'b',
        '3' => 'e',
        '6' or '9' => 'g',
        '#' => 'h',
        '1' or '!' or '|' => 'i',
        '0' => 'o',
        '5' or '$' => 's',
        '7' or '+' => 't',
        _ => c,
    };

    /// <summary>内置弱口令 token(小写快照):常见口令词(中英,含键盘行走)。
    /// 原始小写与 leet 折叠两路子串匹配("1qaz2wsx" 靠原始路命中,"Adm1n" 靠折叠路命中)</summary>
    private static readonly string[] Tokens =
    [
        // 常见口令词(英文高频 + 拼音高频)
        "admin", "passwd", "password", "pass", "pwd", "root", "user", "guest", "test",
        "welcome", "letmein", "trustno", "freedom", "secret", "system", "master", "shadow",
        "monkey", "dragon", "superman", "batman", "spider", "starwars", "pokemon",
        "football", "baseball", "sunshine", "princess", "whatever", "iloveyou", "love",
        "hello", "lorem", "woaini",
        // 键盘行走(字母区 3 连键片段 + 经典整段;"1qaz2wsx" 类由 qaz/wsx 命中)
        "qwer", "asdf", "zxcv", "qaz", "wsx", "edc",
    ];

    /// <summary>
    /// 解析管理员录入的自定义违禁词(多行文本,每行一个)。
    /// 规则:去首尾空白、忽略空行、转小写、去重;单词须为可见 ASCII(33-126)且长度
    /// <see cref="CustomMinLength"/>-<see cref="CustomMaxLength"/>,总数 ≤ <see cref="CustomMaxCount"/>。
    /// 返回错误文案;null=通过(tokens 为归一化后的词表)。
    /// </summary>
    public static string? ParseCustomTokens(string? raw, out IReadOnlyList<string> tokens)
    {
        var result = new List<string>();
        tokens = result;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }

        foreach (var rawLine in raw.Split('\n'))
        {
            var word = rawLine.Trim().ToLowerInvariant();
            if (word.Length == 0)
            {
                continue; // 空行静默忽略
            }

            if (word.Length < CustomMinLength || word.Length > CustomMaxLength)
            {
                return $"违禁词「{word}」长度须为 {CustomMinLength}-{CustomMaxLength} 个字符";
            }

            if (word.Any(c => c is < '!' or > '~'))
            {
                return $"违禁词「{word}」只能包含英文、数字与半角符号(不含空格与汉字)";
            }

            if (result.Contains(word))
            {
                continue; // 重复词静默去重
            }

            result.Add(word);
            if (result.Count > CustomMaxCount)
            {
                return $"自定义违禁词最多 {CustomMaxCount} 个";
            }
        }

        return null;
    }

    /// <summary>从库内已归一化的存储串还原词表(保存时已校验,此处不做防御性拒绝)</summary>
    public static IReadOnlyList<string> FromStored(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored))
        {
            return [];
        }

        return stored.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    }

    /// <summary>是否命中拒绝列表(内置词 + 自定义词;设密路径专用,null/空由 PasswordPolicy.IsValid 先行拦截)</summary>
    public static bool IsWeak(string? password, IReadOnlyCollection<string>? customTokens = null)
    {
        if (string.IsNullOrEmpty(password))
        {
            return false;
        }

        var lower = password.ToLowerInvariant();
        if (HasRepeatRun(lower) || HasSequentialRun(lower))
        {
            return true;
        }

        var folded = string.Create(lower.Length, lower, static (span, source) =>
        {
            for (var i = 0; i < span.Length; i++)
            {
                span[i] = Fold(source[i]);
            }
        });
        foreach (var token in Tokens)
        {
            if (lower.Contains(token, StringComparison.Ordinal) || folded.Contains(token, StringComparison.Ordinal))
            {
                return true;
            }
        }

        if (customTokens is not null)
        {
            foreach (var token in customTokens)
            {
                if (token.Length > 0
                    && (lower.Contains(token, StringComparison.Ordinal) || folded.Contains(token, StringComparison.Ordinal)))
                {
                    return true;
                }
            }
        }

        return false;
    }

    /// <summary>同一字符连续 ≥4 次(aaaa、!!!!、1111)</summary>
    private static bool HasRepeatRun(string s)
    {
        for (var i = 0; i + 3 < s.Length; i++)
        {
            if (s[i] != s[i + 1] || s[i] != s[i + 2] || s[i] != s[i + 3])
            {
                continue;
            }

            return true;
        }

        return false;
    }

    /// <summary>相邻码点 ±1 连续 ≥4 次(abcd/1234 与倒序 dcba/4321;qwer 类键盘行走不满足码点连续,由 Tokens 命中)</summary>
    private static bool HasSequentialRun(string s)
    {
        for (var i = 0; i + 3 < s.Length; i++)
        {
            var step = s[i + 1] - s[i];
            if (Math.Abs(step) != 1)
            {
                continue;
            }

            if (s[i + 2] - s[i + 1] == step && s[i + 3] - s[i + 2] == step)
            {
                return true;
            }
        }

        return false;
    }
}
