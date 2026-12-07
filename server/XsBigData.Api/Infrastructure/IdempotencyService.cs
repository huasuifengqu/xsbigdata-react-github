using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 幂等键仲裁:创建类 POST 携带 <c>Idempotency-Key</c> 头时,按(用户, 路由, 键)唯一索引
/// 仲裁并发——抢到插入的一方真正执行端点,另一方(并发或重进重提)拿到首次执行的响应回放。
/// 键的生命周期分两段:占位行(执行未完成)只活短 TTL,到期自愈;落了完成快照的行
/// 活整个去重窗(24h),窗内同键回放、过期后重新执行,不做永久约束。
///
/// 机制要点:
/// <list type="bullet">
/// <item>并发仲裁靠唯一索引而非先查后插——两个并发请求只有一个 INSERT 成功,无竞态窗口;</item>
/// <item>本仓 DbContext 走 AddDbContextPool(scoped),服务随请求作用域取上下文即可;</item>
/// <item>响应快照只存(状态码, JSON 体),回放是纯字节复读,无副作用;另存请求体指纹,
/// 用途是把"同键换体"的错用挡在复读之前;</item>
/// <item>原子端点失败时回滚占位和业务写入。传统端点遇到业务失败或端点异常时尝试释放占位，
/// 业务成功但快照写入失败时保留占位至过期。</item>
/// </list>
/// </summary>
public class IdempotencyService(XsBigDataDbContext db)
{
    /// <summary>完成快照的去重窗:覆盖「弱网发出→无响应→用户重进重提」的现实时间窗,24h 足够。
    /// 只约束已落快照的完成行,占位行的存活窗见 <see cref="ClaimTtl"/></summary>
    public static readonly TimeSpan RecordTtl = TimeSpan.FromHours(24);

    /// <summary>占位(StatusCode=0,执行未完成)行的存活窗:只需盖住单次请求的最长在途,
    /// 到期自愈，传统端点因进程中断等原因遗留的占位不会无限期返回 409。完成时 SaveResponseAsync
    /// 把同一行续期到 <see cref="RecordTtl"/></summary>
    public static readonly TimeSpan ClaimTtl = TimeSpan.FromMinutes(10);

    internal Task<IDbContextTransaction> BeginAtomicAsync(CancellationToken ct) =>
        db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    internal async Task<AtomicClaimResult> TryClaimAtomicAsync(
        int userId, string route, string key, string? bodyFingerprint, CancellationToken ct)
    {
        var originalLockTimeout = await db.Database
            .SqlQueryRaw<string>("SELECT current_setting('lock_timeout') AS \"Value\"")
            .SingleAsync(ct);
        await db.Database.ExecuteSqlRawAsync("SET LOCAL lock_timeout = '3s'", ct);

        bool claimed;
        try
        {
            claimed = await TryClaimAsync(userId, route, key, bodyFingerprint, ct);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested
            && ex.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.LockNotAvailable })
        {
            db.ChangeTracker.Clear();
            return AtomicClaimResult.LockWaitExpired;
        }

        // 恢复部署原有锁等待档。超时分支由调用方回滚整个事务，随事务还原 SET LOCAL。
        await db.Database.ExecuteSqlAsync($"SELECT set_config('lock_timeout', {originalLockTimeout}, true)", ct);
        return claimed ? AtomicClaimResult.Acquired : AtomicClaimResult.Occupied;
    }

    /// <summary>
    /// 尝试以(用户, 路由, 键)占位。返回 true = 占位成功,调用方执行端点并在完成后
    /// 调 <see cref="SaveResponseAsync"/> 落快照;返回 false = 键已存在(进行中或已完成),
    /// 调用方改走回放/409。过期记录先行清理(同键旧占位不拦新意图)。
    /// <paramref name="bodyFingerprint"/> 随占位一并落库:判据要在"第二发到达"时读得到,
    /// 而那时第一发的请求体早已随它的响应一起过去,事后补不了。
    /// </summary>
    public async Task<bool> TryClaimAsync(int userId, string route, string key, string? bodyFingerprint, CancellationToken ct)
    {
        var now = BeijingClock.Now;
        await db.IdempotencyRecords
            .Where(r => r.UserId == userId && r.Route == route && r.Key == key && r.ExpiresAt < now)
            .ExecuteDeleteAsync(ct);

        db.IdempotencyRecords.Add(new IdempotencyRecord
        {
            UserId = userId,
            Route = route,
            Key = key,
            StatusCode = 0, // 0 = 占位未完成(回放走快照分支,不会见到 0)
            ResponseBody = string.Empty,
            BodyFingerprint = bodyFingerprint,
            ExpiresAt = now + ClaimTtl,
        });
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException ex) when (IsDuplicate(ex))
        {
            db.ChangeTracker.Clear();
            return false;
        }
    }

    /// <summary>释放占位:端点异常或业务失败(信封 success=false / 非 2xx)后调用——
    /// 这两种走向事务都没有产出行,同键重提必须能立即重新执行,不能等占位到期。
    /// 行不存在时静默(重复释放/清理竞态下的幂等语义)</summary>
    public async Task ReleaseClaimAsync(int userId, string route, string key, CancellationToken ct)
    {
        await db.IdempotencyRecords
            .Where(r => r.UserId == userId && r.Route == route && r.Key == key)
            .ExecuteDeleteAsync(ct);
    }

    /// <summary>端点执行完成后落响应快照(行已存在,只更新状态码与体;占位短 TTL 顺带续期为完成快照的去重窗)</summary>
    public async Task SaveResponseAsync(int userId, string route, string key, int statusCode, string body, CancellationToken ct)
    {
        var now = BeijingClock.Now;
        var updated = await db.IdempotencyRecords
            .Where(r => r.UserId == userId && r.Route == route && r.Key == key)
            .ExecuteUpdateAsync(u => u
                .SetProperty(r => r.StatusCode, statusCode)
                .SetProperty(r => r.ResponseBody, body)
                .SetProperty(r => r.ExpiresAt, now + RecordTtl), ct);
        if (updated != 1)
            throw new InvalidOperationException("幂等占位记录丢失，无法保存响应");
    }

    /// <summary>读取既有记录的响应快照(回放用);进行中(StatusCode=0)与过期都返回 null、放行执行。
    /// 一并带回请求体指纹:调用方要在回放**之前**判出"同键换体",回放出去就收不回来了</summary>
    public async Task<(int StatusCode, string Body, string? Fingerprint)?> GetCompletedAsync(
        int userId, string route, string key, CancellationToken ct)
    {
        var now = BeijingClock.Now;
        var record = await db.IdempotencyRecords
            .Where(r => r.UserId == userId && r.Route == route && r.Key == key && r.ExpiresAt >= now)
            .Select(r => new { r.StatusCode, r.ResponseBody, r.BodyFingerprint })
            .SingleOrDefaultAsync(ct);
        return record is { StatusCode: > 0 }
            ? (record.StatusCode, record.ResponseBody, record.BodyFingerprint)
            : null;
    }

    /// <summary>唯一索引冲突判定:只认 Npgsql 的 23505(unique_violation),按 SqlState 而非错误文案——
    /// 文案随本机语言本地化,不可依赖。刻意不铺其它方言分支:本进程运行期只有一个 provider(Npgsql),
    /// 为不存在的场景加分支等于把测试夹具的依赖装进出站产物</summary>
    private static bool IsDuplicate(DbUpdateException ex) =>
        ex.InnerException is Npgsql.PostgresException { SqlState: "23505" };
}

internal enum AtomicClaimResult
{
    Acquired,
    Occupied,
    LockWaitExpired,
}
