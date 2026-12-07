using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 幂等键闸(R6):挂「创建类」POST 端点(端点侧声明走 <see cref="AddIdempotencyKey"/>,
/// 管线侧接线走 <see cref="UseIdempotencyKey"/>,两头都由本类持有)。挂载对象必须是回
/// ApiResponse 信封的端点——成败判据要读信封的 success 位。
/// 覆盖面(哪些端点接了这条机制)由 <c>IdempotencyGatePlacementTests</c> 从路由表反查钉死:
/// 接线是逐端点的事实,这里不存前缀清单——清单不参与判定,改了也不会让覆盖面变化,留着只会误导。
///
/// 请求带 <c>Idempotency-Key</c> 头时按(用户, 路由, 键)仲裁:占位成功 → 端点照常执行,
/// 响应在内存中缓冲。HTTP 2xx 且 success=true 才保存快照，同键重试可回放原响应。
/// 原子端点的并发请求可能等到首个事务提交后直接回放。占位冲突且仍无可回放快照时返回 409。
/// 回放前另过一道请求体指纹判据:同一枚键承载了另一份请求体即拒绝复读(口径见
/// <see cref="ComputeBodyFingerprintAsync"/>)。
/// 不带头的请求、以及没声明 <see cref="AddIdempotencyKey"/> 的端点零开销放行:客户端是唯一知道
/// 「哪两次点击是同一个提交意图」的一方,服务端不猜测。
/// 原子端点（如供需发布）用同一个请求 DbContext 提交业务写入和响应快照，失败时一并回滚。
/// 传统端点的占位单独落库，业务失败或端点异常时尝试释放。若业务已写入但快照失败，
/// 保留占位至 <see cref="IdempotencyService.ClaimTtl"/>，避免立即重试时再写一条。完成快照保留 24 小时。
///
/// 为什么是中间件而不是端点过滤器:minimal API 的端点过滤器跑在**参数绑定之后**——轮到过滤器时
/// JSON 体已被绑定读空,此时取指纹只会得到"空体的 SHA-256"(每份体都一样,判据静默失效)。
/// 该框架事实在 <c>IdempotencyBodyFingerprintTests</c> 里有一条可执行的对拍,改回过滤器就会被点红。
/// 代价是拿不到尚未执行的 <see cref="IResult"/> 对象,成败判据因此改为旁路缓冲真实响应流
/// (而不是把 IResult 提前执行一遍):读到的仍是端点真正写出的状态码与字节。
/// </summary>
public static class IdempotencyKeyGate
{
    /// <summary>给「创建类」POST 端点声明幂等键仲裁(口径见 <see cref="IdempotencyKeyGate"/>)。
    /// 端点须返回带 success 字段的信封。同一个用户在不同路径上可以使用相同的键。</summary>
    /// <param name="builder">要启用幂等处理的端点。</param>
    /// <param name="atomic">启用后，端点须复用请求作用域的 DbContext 及现有事务，由中间件提交。</param>
    public static RouteHandlerBuilder AddIdempotencyKey(this RouteHandlerBuilder builder, bool atomic = false) =>
        builder.WithMetadata(atomic ? IdempotencyKeyMetadata.Atomic : IdempotencyKeyMetadata.Instance);

    /// <summary>挂在 CSRF 校验、认证、授权及限流之后，端点之前。被前置校验拒绝的请求不会占键。</summary>
    public static WebApplication UseIdempotencyKey(this WebApplication app)
    {
        app.Use(async (context, next) =>
        {
            if (!context.Request.Headers.TryGetValue("Idempotency-Key", out var raw)
                || string.IsNullOrWhiteSpace(raw)
                || context.GetEndpoint()?.Metadata.GetMetadata<IdempotencyKeyMetadata>() is not { } metadata)
            {
                await next(context);
                return;
            }

            await ArbitrateAsync(context, next, raw.ToString(), metadata.AtomicCommit,
                context.RequestServices.GetRequiredService<IdempotencyService>(),
                // 本类是静态类,当不了 ILogger<T> 的类型参数——日志类别按全名给
                context.RequestServices.GetRequiredService<ILoggerFactory>()
                    .CreateLogger("XsBigData.Api.Infrastructure.IdempotencyKeyGate"));
        });
        return app;
    }

    private static async Task ArbitrateAsync(HttpContext ctx, RequestDelegate next, string rawKey, bool atomic,
        IdempotencyService svc, ILogger logger)
    {
        var ct = ctx.RequestAborted;
        var key = rawKey.Trim();
        if (key.Length > MaxKeyLength)
        {
            // 文案带上限数值(与 MaxKeyLength 同源插值,防漂移)
            await Results.Json(
                    ApiResult.Fail($"请求头 Idempotency-Key 过长(上限 {MaxKeyLength} 字符)"),
                    statusCode: StatusCodes.Status400BadRequest)
                .ExecuteAsync(ctx);
            return;
        }

        // 键的作用域是用户,没有用户就没有作用域:现挂载点全在认证端点、该 claim 恒存在,
        // 但闸复用到匿名端点时解析失败会把"缺身份"冒成 500——按语义回 401
        if (!int.TryParse(ctx.User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) || userId <= 0)
        {
            await Results.Json(ApiResult.Fail("请先登录"), statusCode: StatusCodes.Status401Unauthorized)
                .ExecuteAsync(ctx);
            return;
        }

        var route = $"POST {WithoutTrailingSlash(ctx.Request.Path)}";
        // 指纹要在仲裁之前算:占位行落库时就得带上它(第二发到达时第一发的体早已不在),
        // 而"之前"必须早于参数绑定——这正是本闸做成中间件的原因,见类注释
        var fingerprint = await ComputeBodyFingerprintAsync(ctx.Request, ct);

        // 已有完成快照 → 字节回放(标记头供排查;状态码与首次一致)
        if (await TryReplayAsync(ctx, svc, userId, route, key, fingerprint, ct))
        {
            return;
        }

        // 声明原子提交的端点使用同一个请求 DbContext；响应在事务成功前只写入内存。
        await using var transaction = atomic ? await svc.BeginAtomicAsync(ct) : null;

        // 占位冲突时，原子端点可再查一次快照。仍无可回放结果时返回 409。
        var claim = atomic
            ? await svc.TryClaimAtomicAsync(userId, route, key, fingerprint, ct)
            : await svc.TryClaimAsync(userId, route, key, fingerprint, ct)
                ? AtomicClaimResult.Acquired
                : AtomicClaimResult.Occupied;
        if (claim != AtomicClaimResult.Acquired)
        {
            if (claim == AtomicClaimResult.LockWaitExpired)
            {
                await transaction!.RollbackAsync(CancellationToken.None);
                logger.LogDebug("幂等占位等待数据库锁超时:{Route}", route);
            }

            // 唯一键冲突可能在并发事务提交后才返回，此时可直接回放其完成结果。
            if (atomic && await TryReplayAsync(ctx, svc, userId, route, key, fingerprint, ct))
                return;

            ctx.Response.Headers["X-Idempotent-Replay"] = "in-flight";
            var message = claim == AtomicClaimResult.LockWaitExpired
                ? "提交暂时无法取得处理资格,请稍后重试"
                : "同一提交正在处理中,请稍候查看结果";
            await Results.Json(ApiResult.Fail(message),
                    statusCode: StatusCodes.Status409Conflict)
                .ExecuteAsync(ctx);
            return;
        }

        // 占位成功:执行端点。旁路缓冲——真实输出先换成内存流,端点写什么就从那里原样读回什么,
        // 成败判据读的正是这份字节(拿到 IResult 是不可能的:闸在端点之前,响应还没成形)
        using var memory = new MemoryStream();
        var originalBody = ctx.Response.Body;
        ctx.Response.Body = memory;
        try
        {
            await next(ctx);
        }
        catch (Exception ex)
        {
            // 端点抛异常=事务没有产出行,立即释放占位让同键可以马上重提——把占位留给 TTL
            // 会让重提被误判成「首次仍在执行」而撞 409 假在途
            ctx.Response.Body = originalBody; // 半截响应不写出:异常交给更外层的兜底处理
            if (!atomic)
            {
                logger.LogError(ex, "带幂等键的创建请求执行失败,释放占位:{Route}", route);
                await svc.ReleaseClaimAsync(userId, route, key, CancellationToken.None);
            }
            throw;
        }

        string body;
        try
        {
            // 让下游可能持有的 PipeWriter 先把字节落到缓冲流,再整份读回
            await ctx.Response.CompleteAsync();
            memory.Position = 0;
            using var reader = new StreamReader(memory, Encoding.UTF8, leaveOpen: true);
            body = await reader.ReadToEndAsync(CancellationToken.None);
            if (IsSuccessfulEnvelope(ctx.Response.StatusCode, body))
            {
                // 快照的读存不随请求中止(客户端断开也要落,回放服务的是之后的重提)
                await svc.SaveResponseAsync(userId, route, key, ctx.Response.StatusCode, body, CancellationToken.None);
                if (transaction is not null)
                    await transaction.CommitAsync(CancellationToken.None);
            }
            else
            {
                // 业务失败(200+success=false 信封或 4xx/5xx 档):失败=服务校验/业务拒绝,
                // 事务没有产出行,释放占位后同键重提重新执行是安全的;若把失败信封快照回放,
                // 客户端「失败保留原键」的修正重提就会永远收到旧错误
                if (transaction is not null)
                    await transaction.RollbackAsync(CancellationToken.None);
                else
                    await svc.ReleaseClaimAsync(userId, route, key, CancellationToken.None);
            }
        }
        catch (Exception ex) when (!atomic)
        {
            // 缓冲/读体/落快照阶段的失败:端点已执行完、记录可能已建,占位必须保留——
            // 此刻释放,同键重提会重复建记录;宁让短期重试拿 409「稍后查看结果」,
            // 残留占位由短 TTL 自愈。快照失败不推翻业务结果,响应照旧写给客户端
            logger.LogError(ex, "幂等键快照捕获失败,保留占位:{Route}", route);
        }
        finally
        {
            ctx.Response.Body = originalBody;
        }

        memory.Position = 0;
        await memory.CopyToAsync(ctx.Response.Body, ct);
    }

    private static async Task<bool> TryReplayAsync(HttpContext ctx, IdempotencyService svc,
        int userId, string route, string key, string? fingerprint, CancellationToken ct)
    {
        if (await svc.GetCompletedAsync(userId, route, key, ct) is not { } done)
            return false;

        if (SameKeyDifferentBody(done.Fingerprint, fingerprint))
        {
            await Results.Json(
                    ApiResult.Fail("同一枚 Idempotency-Key 承载了不同的请求体,请换新键后重新提交"),
                    statusCode: StatusCodes.Status400BadRequest)
                .ExecuteAsync(ctx);
            return true;
        }

        ctx.Response.Headers["X-Idempotent-Replay"] = "true";
        await Results.Text(done.Body, "application/json", Encoding.UTF8, done.StatusCode).ExecuteAsync(ctx);
        return true;
    }

    /// <summary>幂等键长度护栏:UUID 形态 36 字符,超长的键只可能是客户端实现错误。
    /// 只设上限不设格式校验:键的生成与生命周期归客户端,服务端不猜测其内部结构</summary>
    public const int MaxKeyLength = 128;

    /// <summary>路由键去尾斜杠:路由对尾斜杠不敏感(<c>POST /api/sensors/</c> 照样命中创建端点),
    /// 键却按字面分档——不归一等于给每种写法留一条"换个写法重提即绕过去重"的旁路</summary>
    private static string WithoutTrailingSlash(PathString path)
    {
        var value = path.Value ?? string.Empty;
        return value.Length > 1 ? value.TrimEnd('/') : value;
    }

    /// <summary>成败判据:HTTP 2xx 且信封 success 位为真。挂载端点的响应只会是 ApiResponse/ApiResult 信封,
    /// 读不懂的 2xx 一律按失败处理——释放占位可重提,绝不把没读懂的响应当成功快照回放</summary>
    private static bool IsSuccessfulEnvelope(int statusCode, string body)
    {
        if (statusCode is < 200 or >= 300)
            return false;
        try
        {
            using var doc = JsonDocument.Parse(body);
            return doc.RootElement.ValueKind == JsonValueKind.Object
                && doc.RootElement.TryGetProperty("success", out var success)
                && success.ValueKind == JsonValueKind.True;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    /// <summary>可指纹化的请求体上限:JSON 创建体(表单字段拼出来的那一份)现实体量远小于此。
    /// 上限同时是"声明长度可信"的余量——超过即不认领,不为一条判据去缓冲一个大体</summary>
    internal const int FingerprintMaxBodyBytes = 256 * 1024;

    /// <summary>
    /// 请求体指纹(SHA-256 十六进制小写),只认领"声明为 JSON 且长度已知且不超过上限"的体,
    /// 其余(multipart 附件表单、分块传输、超限体、指纹机制上线前的存量行)一律 null。
    /// multipart 不认领是算过代价的:它的体里装着附件字节,取指纹要把整段缓冲下来再让端点二次读取,
    /// 成本正好压在附件上传这条最热最慢的路径上;而"跨形态复用同一枚键"只有直调方才做得到,
    /// 直调方打 JSON 又是常态——覆盖面与代价不对称,就不该为它付缓冲。
    /// 闸在参数绑定之前读体(绑定之后只能读到空,见类注释),读罢 EnableBuffering 的回卷把同一份
    /// 字节交回给端点绑定。
    /// </summary>
    internal static async Task<string?> ComputeBodyFingerprintAsync(HttpRequest request, CancellationToken ct)
    {
        if (!request.HasJsonContentType())
            return null;
        // 未知长度(分块)不认领:判不了大小就无从决定要不要缓冲
        if (request.ContentLength is not (> 0 and <= FingerprintMaxBodyBytes))
            return null;

        // 内存阈值取到上限:这个尺寸以内全程留在内存缓冲,不落临时文件;bufferLimit 同值,
        // 声明长度撒谎时读到超限即抛,而不是任由它按声明之外的量吃内存
        request.EnableBuffering(FingerprintMaxBodyBytes, FingerprintMaxBodyBytes);
        request.Body.Position = 0;
        using var sha = System.Security.Cryptography.SHA256.Create();
        var digest = await sha.ComputeHashAsync(request.Body, ct);
        request.Body.Position = 0;
        return Convert.ToHexStringLower(digest);
    }

    /// <summary>同键换体判据:两侧都认领了指纹且不等才算冲突。任一侧为 null 即证据不足,
    /// 维持原行为照常回放——指纹的作用是拦住一次错得明显的复读,不是新增一次本该成功的拒绝。
    /// 键在途(占位未落快照)时不参与本判据:那一档无论如何都回 409,语义上没有可错放的复读</summary>
    private static bool SameKeyDifferentBody(string? stored, string? current) =>
        stored is not null && current is not null && !string.Equals(stored, current, StringComparison.Ordinal);
}

/// <summary>幂等键挂载标记:让"哪些端点接了这条机制"在路由表上读得出来。闸按整条管线生效、
/// 逐端点认领,认领这件事只有这份元数据说得出,而 <see cref="IdempotencyKeyGate"/> 的闸也只认它
/// ——声明与生效同源,不会各说一套(反查在测试里,真跑在管线用例里)</summary>
public sealed class IdempotencyKeyMetadata
{
    internal static readonly IdempotencyKeyMetadata Instance = new(false);
    internal static readonly IdempotencyKeyMetadata Atomic = new(true);

    internal bool AtomicCommit { get; }

    private IdempotencyKeyMetadata(bool atomicCommit)
    {
        AtomicCommit = atomicCommit;
    }
}
