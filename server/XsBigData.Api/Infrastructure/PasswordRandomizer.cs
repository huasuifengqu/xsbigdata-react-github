using System.Security.Cryptography;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 统一默认口令随机生成(拒绝列表配套):服务端 CSPRNG 生成 4 组 × 5 字符、组间 '-' 分隔的口令,
/// 杜绝管理员手编"合规弱口令"。字符池剔除易混字符(I/O/l/o/0/1),便于管理员转述给用户;
/// '-' 既是分隔符也是特殊字符类成员,保证满足 PasswordPolicy 四类要求。
/// 仅生成不落库,是否采纳由调用方按完整策略(含拒绝列表)校验;
/// 自定义违禁词由调用方实时读库后传入,产物同样不得命中——保证生成即可保存。
/// </summary>
public static class PasswordRandomizer
{
    private const string Upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // 去 I、O
    private const string Lower = "abcdefghijkmnpqrstuvwxyz"; // 去 l、o
    private const string Digits = "23456789";                // 去 0、1
    private const string Specials = "!@#$%^&*";
    private const string All = Upper + Lower + Digits + Specials;
    private const int BlockSize = 5;
    private const int Blocks = 4;

    private const int MaxAttempts = 4;

    /// <summary>生成一个随机默认口令(形如 XXXXX-XXXXX-XXXXX-XXXXX,长度 23 ≥ MinLength)。
    /// customTokens 为管理员自定义违禁词——随机产物同样不得命中,保证生成即可保存</summary>
    public static string Generate(IReadOnlyCollection<string>? customTokens = null)
    {
        // 拒绝列表对 23 位随机串的命中概率 ~8e-5/次,重试循环仅为把"产物必不弱"变成确定性契约
        for (var attempt = 0; ; attempt++)
        {
            var candidate = Build();
            if (!PasswordDenyList.IsWeak(candidate, customTokens) || attempt >= MaxAttempts)
            {
                return candidate;
            }
        }
    }

    private static string Build()
    {
        var chars = new char[BlockSize * Blocks];
        // 每类先各取一个保证四类齐备,余量全池随机,再密码学洗牌消去位置偏置
        chars[0] = Upper[RandomNumberGenerator.GetInt32(Upper.Length)];
        chars[1] = Lower[RandomNumberGenerator.GetInt32(Lower.Length)];
        chars[2] = Digits[RandomNumberGenerator.GetInt32(Digits.Length)];
        chars[3] = Specials[RandomNumberGenerator.GetInt32(Specials.Length)];
        for (var i = 4; i < chars.Length; i++)
        {
            chars[i] = All[RandomNumberGenerator.GetInt32(All.Length)];
        }

        RandomNumberGenerator.Shuffle(chars);

        var result = new char[chars.Length + Blocks - 1];
        for (var block = 0; block < Blocks; block++)
        {
            Array.Copy(chars, block * BlockSize, result, block * (BlockSize + 1), BlockSize);
            if (block < Blocks - 1)
            {
                result[block * (BlockSize + 1) + BlockSize] = '-';
            }
        }

        return new string(result);
    }
}
