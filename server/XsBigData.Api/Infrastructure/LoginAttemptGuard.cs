using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>登录失败锁定参数(配置节 Authentication:Login)。按用户名与来源 IP 分别计数。</summary>
public sealed class LoginLockoutOptions
{
    public bool Enabled { get; set; } = true;

    /// <summary>触发锁定的窗口内失败次数。审查 N-13:0/负数 = 永不锁定,启动即失败。</summary>
    [Range(1, int.MaxValue)]
    public int MaxFailedAttempts { get; set; } = 5;

    /// <summary>失败计数的回看窗口(分钟)。审查 N-13:必须为正。</summary>
    [Range(1, int.MaxValue)]
    public int WindowMinutes { get; set; } = 15;

    /// <summary>锁定时长(分钟)。审查 N-13:必须为正。</summary>
    [Range(1, int.MaxValue)]
    public int LockoutMinutes { get; set; } = 15;
}

/// <summary>限流判定结果。</summary>
public sealed record LoginAttemptVerdict(bool Allowed, int RemainingAttempts, TimeSpan? RetryAfter)
{
    public static readonly LoginAttemptVerdict AllowedAll = new(true, int.MaxValue, null);
}

/// <summary>
/// 单键(用户名或 IP)的限流计数状态(auth_login_throttle 行投影,列别名对齐属性名)。
/// 时间一律 UTC(列均为 timestamptz;原生 SQL 的 DateTime 参数 Npgsql 也只收 UTC)。
/// </summary>
public sealed class ThrottleEntryState
{
    public DateTime WindowStart { get; init; }

    public int FailureCount { get; init; }

    public DateTime? LockedUntil { get; init; }
}

/// <summary>
/// 限流判定纯函数(S-11):窗口/锁定/剩余次数的语义真源,单测直接覆盖。
/// 前提是开关已启用且阈值为正(短路在 guard 层完成);失败累加的原子性由
/// guard 的 UPSERT SQL 保证,本类只做无副作用的判定。
/// </summary>
public static class LoginThrottlePolicy
{
    /// <summary>按当前状态判定是否允许尝试:无记录满额放行;锁定中拒绝并给剩余等待。</summary>
    public static LoginAttemptVerdict Check(ThrottleEntryState? state, DateTime now, LoginLockoutOptions opt)
    {
        if (state is null)
        {
            return new LoginAttemptVerdict(true, opt.MaxFailedAttempts, null);
        }

        if (state.LockedUntil is { } until && until > now)
        {
            return new LoginAttemptVerdict(false, 0, until - now);
        }

        // 窗口已滚过则历史失败清零(与 UPSERT 的 window_start 重置同一口径:>= 窗口起点算窗口内)
        var count = state.WindowStart >= now.AddMinutes(-opt.WindowMinutes) ? state.FailureCount : 0;
        return new LoginAttemptVerdict(true, Math.Max(0, opt.MaxFailedAttempts - count), null);
    }
}

/// <summary>
/// 登录失败锁定(安全审查原报告第 4 条;S-11:计数从进程内存迁到 PG 共享存储)。
///
/// 此前 <c>POST /api/auth/login</c> 可被无限次调用爆破弱密码,且失败不落任何记录,无法溯源。
///
/// 规则:窗口(默认 15 分钟)内累计失败达阈值(默认 5 次)即锁定(默认 15 分钟)。
/// 「用户名」与「来源 IP」两个维度各自计数、任一触发即拒绝:
///   - 单源爆破被 IP 维度拦住;
///   - 跨源对同一账号爆破被用户名维度拦住。
///
/// 实现(S-11):计数落 PG 表 auth_login_throttle(DbSeeder 启动时幂等建表),
/// 多实例部署共享同一份计数,限流不再依赖单进程内存。失败累加由 UPSERT 原子完成,
/// 并发/多实例下计数不会丢(读-改-写会丢计数,故不用);判定走 <see cref="LoginThrottlePolicy"/>。
/// 锁定中的尝试直接拒绝且**不写审计**——此时已被限流,逐条落库只会把爆破放大成审计表 DoS;
/// 真正走到密码比对的失败才落审计(每键每窗口最多 MaxFailedAttempts 条,量可控)。
/// 过期行由失败记录低频顺带清理(每 CleanupEvery 次),表规模随有效窗口收敛,无需额外后台任务。
/// </summary>
public sealed class LoginAttemptGuard(XsBigDataDbContext db, IOptions<AuthOptions> options)
{
    /// <summary>清理过期行的失败次数间隔:低频维护,避免每次失败都多打一条 DELETE。</summary>
    private const int CleanupEvery = 256;

    /// <summary>管理端 realm(限流键维度,审查 XS-SEC-04)。</summary>
    public const string RealmManagement = "mgmt";

    /// <summary>门户 realm(限流键维度,审查 XS-SEC-04)。</summary>
    public const string RealmPortal = "portal";

    /// <summary>静态计数器:多实例各自计数无妨,清理本身幂等。</summary>
    private static int cleanupCounter;

    private readonly LoginLockoutOptions opt = options.Value.Login;

    private bool IsThrottlingEnabled => opt.Enabled && opt.MaxFailedAttempts > 0;

    /// <summary>锁定阈值(渐进验证码等调用方需要按它反推"已失败次数",开放只读)。</summary>
    public int MaxFailedAttempts => opt.MaxFailedAttempts;

    /// <summary>
    /// 判定该「realm + 用户名 + IP」组合当前是否允许尝试登录。
    /// 审查 XS-SEC-04:键必须携带系统维度(realm)——管理端与门户共用用户名桶时,
    /// 匿名攻击者可借门户端点把管理端 admin 锁死(两表账号独立,失败计数却共享)。
    /// </summary>
    public async Task<LoginAttemptVerdict> CheckAsync(string realm, string username, string? ip, CancellationToken ct = default)
    {
        if (!IsThrottlingEnabled)
        {
            return LoginAttemptVerdict.AllowedAll;
        }

        var now = DateTime.UtcNow;
        var userVerdict = await CheckKeyAsync($"u:{realm}:{username}", now, ct);
        if (!userVerdict.Allowed)
        {
            return userVerdict;
        }

        // IP 维度键经 RemoteIpKeys 归一化:IPv6 取 /64 前缀,防伪造海量后缀地址各存一份计数
        // 把锁定表撑爆、单源爆破阈值失效(审查 2026-09-28)
        var ipKey = RemoteIpKeys.PartitionKey(ip);
        return ipKey is null ? userVerdict : await CheckKeyAsync($"i:{realm}:{ipKey}", now, ct);
    }

    /// <summary>记录一次失败(用户名与 IP 两个维度同时累计;键带 realm 维度,见 CheckAsync)。</summary>
    public async Task RecordFailureAsync(string realm, string username, string? ip, CancellationToken ct = default)
    {
        if (!IsThrottlingEnabled)
        {
            return;
        }

        var now = DateTime.UtcNow;
        await RecordKeyFailureAsync($"u:{realm}:{username}", now, ct);
        var ipKey = RemoteIpKeys.PartitionKey(ip);
        if (ipKey is not null)
        {
            await RecordKeyFailureAsync($"i:{realm}:{ipKey}", now, ct);
        }

        // 低频清理窗口已滚过且未在锁定中的行,防伪造海量 IP 把表撑爆(对应原内存版的键数上限)
        if (Interlocked.Increment(ref cleanupCounter) % CleanupEvery == 0)
        {
            await db.Database.ExecuteSqlAsync(
                $"""
                DELETE FROM auth_login_throttle
                WHERE window_start < {now.AddMinutes(-opt.WindowMinutes)}
                  AND (locked_until IS NULL OR locked_until < {now})
                """, ct);
        }
    }

    /// <summary>
    /// 登录成功,只清该用户名的累计。
    /// 安全审查 M-3(2026-09-10):不再连带清空 IP 维度桶——否则攻击者持任一有效账号成功登录一次
    /// 即可把 i:{ip} 清零,对海量用户名做"每人 5 次/窗口"的分布式口令喷洒,IP 维度形同虚设。
    /// IP 桶不改清空语义:正常使用者与攻击者共享出口 IP 时,成功登录后剩余的失败计数
    /// 随窗口滚动自然衰减,不影响本人后续登录(锁定未触发时计数不阻断)。
    /// </summary>
    public async Task RecordSuccessAsync(string realm, string username, CancellationToken ct = default)
    {
        var userKey = $"u:{realm}:{username}";
        await db.Database.ExecuteSqlAsync(
            $"DELETE FROM auth_login_throttle WHERE throttle_key = {userKey}", ct);
    }

    private async Task<LoginAttemptVerdict> CheckKeyAsync(string key, DateTime now, CancellationToken ct)
    {
        // 列名保持 snake_case 原样(UseSnakeCaseNamingConvention 会把 SqlQuery 的期望列名转成
        // snake_case,起 "WindowStart" 这类引号别名反而对不上——先例见 DeviceScreenEndpoints.LatestReading)
        var state = await db.Database.SqlQuery<ThrottleEntryState>(
            $"""
            SELECT window_start, failure_count, locked_until
            FROM auth_login_throttle WHERE throttle_key = {key}
            """).SingleOrDefaultAsync(ct);
        return LoginThrottlePolicy.Check(state, now, opt);
    }

    /// <summary>
    /// 原子累加失败并按需设锁定(单条 UPSERT,多实例并发不丢计数):
    /// 窗口已滚过(行内 window_start 早于本轮窗口起点)则重置计数,否则 +1;
    /// 重置后首击即达阈值(阈值 ≤ 1)或窗口内累加达阈值时设置 locked_until。
    /// </summary>
    private async Task RecordKeyFailureAsync(string key, DateTime now, CancellationToken ct)
    {
        var windowStart = now.AddMinutes(-opt.WindowMinutes);
        var lockedUntil = now.AddMinutes(opt.LockoutMinutes);
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO auth_login_throttle AS t (throttle_key, window_start, failure_count, locked_until)
            VALUES ({key}, {now}, 1, NULL)
            ON CONFLICT (throttle_key) DO UPDATE SET
                window_start  = CASE WHEN t.window_start < {windowStart} THEN {now} ELSE t.window_start END,
                failure_count = CASE WHEN t.window_start < {windowStart} THEN 1 ELSE t.failure_count + 1 END,
                locked_until  = CASE
                    WHEN t.window_start < {windowStart} AND {opt.MaxFailedAttempts} <= 1 THEN {lockedUntil}
                    WHEN t.window_start < {windowStart} THEN NULL
                    WHEN t.failure_count + 1 >= {opt.MaxFailedAttempts} THEN {lockedUntil}
                    ELSE t.locked_until
                END
            """, ct);
    }
}
