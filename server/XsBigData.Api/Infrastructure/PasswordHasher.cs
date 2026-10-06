using System.Security.Cryptography;
using System.Text;
using Isopoh.Cryptography.Argon2;
using Isopoh.Cryptography.SecureArray;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 口令哈希统一入口:纯 Argon2id,只产只验 <c>$argon2id$v=19$m=…$</c> 串。
///
/// 为什么从时间维强度型哈希(work 12 档)换 Argon2id:旧方案的强度全押在时间维(迭代数)上,
/// GPU/ASIC 可以把整份计算搬到显存里摊平,攻击者并行试算时不需要多占一字节内存;Argon2id
/// 每条候选都要先占满 64MiB 工作矩阵,批量破解的并行度由显存容量与内存带宽决定而不是核数——
/// 用户侧单次耗时相近,破解侧成本高一个量级。默认档 m=64MiB/t=3/p=1(OWASP 口令存储
/// 推荐档),盐 16 字节、输出 256 位。
///
/// 本系统未进生产、无需要兼容的存量哈希:验证侧不做双格式分支,落库串统一 Argon2id;
/// 参数写在串内自洽(升级参数后旧串仍按串内值复算),日后再引透明重哈希属二期。
/// </summary>
public static class PasswordHasher
{
    /// <summary>默认 Argon2id 内存代价(KiB)= 64 MiB:OWASP 推荐档,也是单次验证的峰值工作集——
    /// 按「同时派生并发数 × 64MiB」给容器/虚机留内存余量(并发上限见 PasswordDerivationGate)</summary>
    private const int DefaultMemoryKiB = 65_536;

    /// <summary>默认 Argon2id 时间代价(迭代遍数)</summary>
    private const int DefaultTimeCost = 3;

    /// <summary>并行度恒为 1:单机部署下登录并发由派生闸排队控制,拉高 Lane 只是把一次验证摊到多核,
    /// 不提高破解的内存门槛(真正的内存困难度由 MemoryKiB 决定)</summary>
    private const int Parallelism = 1;

    /// <summary>Argon2id 输出 256 位</summary>
    private const int HashSize = 32;

    /// <summary>盐 16 字节</summary>
    private const int SaltSize = 16;

    // Configure(启动期定型)的钳位区间:下限保证测试/低配环境仍走真实 Argon2 代码路径
    // (8192 KiB = 8 MiB,不是把算法 mock 掉);上限即生产默认档——配置只能往下省,不能往上超
    private const int MinMemoryKiB = 8_192;
    private const int MaxMemoryKiB = DefaultMemoryKiB;
    private const int MinTimeCost = 1;
    private const int MaxTimeCost = 3;

    /// <summary>验证前对串内参数的护栏上限:哈希串里的 m/t/p 决定这次验证要烧多少内存和时间,
    /// 只按「我们将来可能升到哪儿」放,而不是照单全收——库里一行被篡改成 m=4194304 就等于
    /// 送进来一次 OOM。护栏独立于当前配置档(串内参数落在护栏内即按串内值验证)</summary>
    private const int MaxGuardedMemoryKiB = 1_048_576; // 1 GiB
    private const int MaxGuardedTimeCost = 20;
    private const int MaxGuardedParallelism = 8;

    private const string Argon2Prefix = "$argon2id$";
    private const string Argon2VersionTag = "v=19";

    // 当前生效参数:启动期由 Configure 一次定型(builder 阶段写、此后只读),运行期不再变更。
    // 未配置即生产默认档
    private static int memoryKiB = DefaultMemoryKiB;
    private static int timeCost = DefaultTimeCost;

    private static string Argon2Params => $"m={memoryKiB},t={timeCost},p={Parallelism}";

    /// <summary>
    /// 启动期定型 Argon2 参数(读自 XsBigData:Argon2:MemoryKiB/TimeCost,见 Program.cs):
    /// 参数被钳位进安全区间,m∈[8192,65536]、t∈[1,3]、p 恒 1。集成测试以 8192/1 降参跑
    /// 真实算法路径;生产不配置即默认档。必须在宿主装配 MapXxxEndpoints 之前调用——
    /// 端点类的静态 DummyHash 在类初始化时派生,晚于它定型会造成兜底哈希与真实哈希参数不一致。
    /// 串内参数自洽,定型只影响新产哈希,不改变既有串的验证行为。
    /// </summary>
    public static void Configure(int memoryKiB, int timeCost)
    {
        PasswordHasher.memoryKiB = Math.Clamp(memoryKiB, MinMemoryKiB, MaxMemoryKiB);
        PasswordHasher.timeCost = Math.Clamp(timeCost, MinTimeCost, MaxTimeCost);
    }

    public static string Hash(string password)
    {
        var config = NewConfig(password, RandomNumberGenerator.GetBytes(SaltSize));
        return Argon2.Hash(config);
    }

    public static bool Verify(string password, string storedHash)
    {
        if (string.IsNullOrWhiteSpace(storedHash)
            || !storedHash.StartsWith(Argon2Prefix, StringComparison.Ordinal))
        {
            return false;
        }

        // 参数在串里,验证即按写入时的 m/t/p 复算;超护栏或结构畸形直接拒——
        // 不把串交给库去解码(畸形串让库抛异常 = 把一次登录变成 500)
        if (!WithinGuardedParams(storedHash))
        {
            return false;
        }

        try
        {
            // 第三个参数是验证侧线程并行度,与串内 p=1 同值
            return Argon2.Verify(storedHash, password, Parallelism, ArrayCall);
        }
        catch (FormatException)
        {
            // 盐/哈希段不是合法 base64(库里被手写或被改坏):按验证失败处理,不能让一次登录变 500
            return false;
        }
    }

    /// <summary>内存保护策略:沿用库默认的清零(Sensitive 缓冲区退出即抹掉),但把 OS 锁内存换成空操作。
    /// 默认实现在 mlock/VirtualLock 失败时抛 LockFailException,而 systemd 服务的 LimitMEMLOCK 默认
    /// 仅数 MiB——让「能不能登录」取决于内核内存配额是不可接受的可用性耦合:口令哈希只允许更慢,
    /// 不允许失败。代价是这 64MiB 中间矩阵可被换页(其中只有派生中间量、不含口令明文)。</summary>
    private static readonly SecureArrayCall ArrayCall = new(
        SecureArray.DefaultCall.ZeroMemory,
        (_, _) => null,
        SecureArray.DefaultCall.UnlockMemory,
        SecureArray.DefaultCall.Os);

    private static Argon2Config NewConfig(string password, byte[] salt) => new()
    {
        Type = Argon2Type.HybridAddressing, // Argon2id:数据无关寻址抗侧信道 + 数据相关寻址抗 GPU
        Version = Argon2Version.Nineteen,   // v19:现行版本
        MemoryCost = memoryKiB,
        TimeCost = timeCost,
        Lanes = Parallelism,
        Threads = Parallelism,
        HashLength = HashSize,
        SecureArrayCall = ArrayCall,
        Password = Encoding.UTF8.GetBytes(password),
        Salt = salt,
    };

    /// <summary>串内参数是否落在护栏内(结构不合法一并拒掉,避免把畸形串交给库去解码):
    /// 严格形态 <c>$argon2id$v=19$m=,t=,p=$盐$哈希</c>,出现未知键/重复段/非数字都算畸形。</summary>
    private static bool WithinGuardedParams(string storedHash)
    {
        var parts = storedHash.Split('$');
        if (parts.Length != 6 || parts[1] != "argon2id" || parts[2] != Argon2VersionTag)
        {
            return false;
        }

        int? memory = null, time = null, lanes = null;
        foreach (var item in parts[3].Split(','))
        {
            var kv = item.Split('=');
            if (kv.Length != 2 || !int.TryParse(kv[1], out var value))
            {
                return false;
            }

            switch (kv[0])
            {
                case "m": memory = value; break;
                case "t": time = value; break;
                case "p": lanes = value; break;
                default: return false;
            }
        }

        return memory is > 0 and <= MaxGuardedMemoryKiB
            && time is > 0 and <= MaxGuardedTimeCost
            && lanes is > 0 and <= MaxGuardedParallelism;
    }
}
