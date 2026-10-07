using System.Linq.Expressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Devices;

/// <summary>
/// 设备台账 CRUD 声明式规格(M-2):六类台账(传感器/录像机/摄像机/通讯设备/控制器/设备型号)
/// 的 5 个标准端点(分页清单/新增/编辑/启停/删除)行为完全同构,差异只在少量注入点。
/// 骨架 <see cref="LedgerCrud.MapLedgerCrud"/> 按本规格统一注册端点,保证行为逐字等价、改一处全类生效。
/// </summary>
/// <typeparam name="TEntity">台账实体(实现 <see cref="ILedgerEntity"/>)。</typeparam>
/// <typeparam name="TRow">清单行 DTO。</typeparam>
/// <typeparam name="TReq">新增/编辑共用请求体。</typeparam>
public sealed class LedgerSpec<TEntity, TRow, TReq>
    where TEntity : class, ILedgerEntity
    where TReq : class
{
    // ---- 路由与权限 ----

    /// <summary>路由前缀(如 /api/sensors)。</summary>
    public required string RoutePrefix { get; init; }

    /// <summary>Swagger 分组标签。</summary>
    public required string Tag { get; init; }

    /// <summary>审计事件类型(与实体名词分离:如 eventType=硬盘录像机、文案=录像机)。</summary>
    public required string AuditLabel { get; init; }

    /// <summary>实体名词(审计文案与"不存在"提示用,如 录像机)。</summary>
    public required string EntityNoun { get; init; }

    /// <summary>权限码前缀,按 AppPermissions 的 {prefix}:list/add/edit/delete/enable 命名约定拼接。</summary>
    public required string PermissionPrefix { get; init; }

    /// <summary>禁用补校验权限码(如 sensor:disable);null = 不挂 state 端点。</summary>
    public string? DisablePermission { get; init; }

    // ---- 清单查询 ----

    /// <summary>清单行投影(null = 不挂分页清单端点,如设备型号的清单含枚举过滤走手写)。</summary>
    public Expression<Func<TEntity, TRow>>? ProjectTo { get; init; }

    /// <summary>keyword 过滤(调用方保证非空白)。</summary>
    public Func<IQueryable<TEntity>, string, IQueryable<TEntity>>? SearchFilter { get; init; }

    /// <summary>范围过滤(传感器/摄像机的 plotId、通讯设备的 baseId;querystring 参数名属前端契约,骨架统一承接)。</summary>
    public Func<IQueryable<TEntity>, int, IQueryable<TEntity>>? ScopeFilter { get; init; }

    /// <summary>
    /// 实体 → 基地 id 表达式(按基地数据范围:清单过滤与改/删/启停越权兜底共用同一谓词;null = 无基地归属,不参与过滤)。
    /// 约定顶层显式 (int?) 转换(如 c =&gt; (int?)c.BaseId),便于 DataScope 剥离后翻译 IN/= ANY。
    /// </summary>
    public Expression<Func<TEntity, int?>>? BasePath { get; init; }

    /// <summary>
    /// 写操作(新增/编辑)目标归属解析:按外键显式查一层导航(表达式无法对未附加实体求值),与 BasePath 同口径。
    /// BasePath 非 null 时必须提供;骨架在 SaveChanges 前校验目标基地 ∈ 允许集,越权回 404。
    /// </summary>
    public Func<XsBigDataDbContext, TEntity, CancellationToken, Task<int?>>? ResolveBaseAsync { get; init; }

    // ---- 业务校验 ----

    /// <summary>唯一性等业务校验(新增/编辑共用);返回 null = 通过,非空 = 直接返回给前端的错误消息。excludeId 为编辑时排除自身。</summary>
    public Func<XsBigDataDbContext, TReq, int?, CancellationToken, Task<string?>>? ValidateAsync { get; init; }

    // ---- 保存映射 ----

    /// <summary>新增构造(业务字段;创建人/创建时间由骨架回填)。带 IServiceProvider 供录像机密码加密等场景解析服务。</summary>
    public required Func<IServiceProvider, TReq, TEntity> CreateEntity { get; init; }

    /// <summary>编辑覆盖(业务字段;带 IServiceProvider 同上,录像机"留空不改密"在此表达)。</summary>
    public required Action<IServiceProvider, TEntity, TReq> ApplyEntity { get; init; }

    // ---- 删除守卫 ----

    /// <summary>删除前引用校验;返回非空 = 拒删原因(如"该录像机下存在摄像机")。null = 无守卫。</summary>
    public Func<XsBigDataDbContext, int, CancellationToken, Task<string?>>? DeleteGuardAsync { get; init; }

    /// <summary>外键存在性校验(新增/编辑通用,请求体可直接引用):返回非空 = 拒绝原因。外键传不存在 id 直接落库会 FK 500。</summary>
    public Func<XsBigDataDbContext, TReq, CancellationToken, Task<string?>>? FkValidateAsync { get; init; }

    // ---- 审计 ----

    /// <summary>审计文案中的实体名(如 $"{Name}({Code})" 或 Name)。</summary>
    public required Func<TEntity, string> Describe { get; init; }
}

/// <summary>
/// 台账 CRUD 泛型骨架(M-2):把六类设备台账端点的分页查询/新增/编辑/启停/删除
/// 收敛为一份实现,由 <see cref="LedgerSpec{TEntity,TRow,TReq}"/> 声明差异。
/// 行为与收敛前各手写端点逐字等价(含响应信封、审计文案、权限码),DeviceClass 因全量清单/树形环检测等特异行为保留手写。
/// </summary>
public static class LedgerCrud
{
    /// <summary>启停请求体(收敛前各台账文件各自定义了一份同形 record,统一到此)。</summary>
    public sealed record SetStateRequest(bool State);

    /// <summary>按规格注册 5 个标准台账端点;返回原 builder 保持 Program.cs 链式调用不变。</summary>
    public static IEndpointRouteBuilder MapLedgerCrud<TEntity, TRow, TReq>(
        this IEndpointRouteBuilder app, LedgerSpec<TEntity, TRow, TReq> spec)
        where TEntity : class, ILedgerEntity
        where TReq : class
    {
        var group = app.MapGroup(spec.RoutePrefix).WithTags(spec.Tag);

        // 审查修复 2026-10-07 A-1:有基地归属(BasePath)的台账,骨架内一处挂数据范围标记,
        // 清单/新增/编辑/启停/删除五端点随组继承——数据范围接线由 DataScopeEnforcementScanTests 扫描兜底
        if (spec.BasePath is not null)
        {
            group.WithDataScopeEnforced();
        }

        // 分页清单(PlotId/BaseId 双参数承接前端契约:传感器/摄像机传 plotId,通讯设备传 baseId)
        if (spec.ProjectTo is { } project)
        {
            // 局部函数捕获 spec(路由注册形态与收敛前手写方法组一致)
            async Task<IResult> ListAsync(
                XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct,
                int page = 1, int pageSize = QueryLimits.PageSizeSmall,
                string? keyword = null, int? plotId = null, int? baseId = null, bool? state = null)
            {
                Paging.Clamp(ref page, ref pageSize);
                var query = db.Set<TEntity>().AsNoTracking();
                if (!string.IsNullOrWhiteSpace(keyword) && spec.SearchFilter is { } search)
                {
                    query = search(query, keyword);
                }

                if (spec.ScopeFilter is { } scope)
                {
                    if (plotId.HasValue)
                    {
                        query = scope(query, plotId.Value);
                    }
                    else if (baseId.HasValue)
                    {
                        query = scope(query, baseId.Value);
                    }
                }

                // 按基地数据范围(与 querystring 的 plotId/baseId 叠加;非全域用户只见关联集,全域选中基地则收窄)
                if (spec.BasePath is { } basePath)
                {
                    var dataScope = await scopeCtx.GetAsync(ct);
                    if (dataScope.ToPredicate(basePath) is { } inScope)
                    {
                        query = query.Where(inScope);
                    }
                }

                if (state.HasValue)
                {
                    query = query.Where(e => e.State == state.Value);
                }

                var total = await query.CountAsync(ct);
                var items = await query
                    .OrderBy(e => e.SortOrder).ThenByDescending(e => e.Id)
                    .Skip((page - 1) * pageSize).Take(pageSize)
                    .Select(project)
                    .ToListAsync(ct);

                return Results.Ok(ApiResponse<PagedResult<TRow>>.Ok(new PagedResult<TRow>(items, total, pageSize)));
            }

            group.MapGet("/", ListAsync).RequirePermission($"{spec.PermissionPrefix}:list")
                .ProducesEnvelope<PagedResult<TRow>>();
        }

        // 新增(Delegate 形态:泛型骨架的 body 参数 TReq 为类型参数,方法组直接传 MapPost 会触发
        // RouteHandlerAnalyzer 对 ITypeParameterSymbol 的 AD0001 崩溃;经 Delegate 静态类型传入可让
        // 分析器拿不到 lambda 签名而跳过,运行时参数绑定行为与直接传方法组一致)
        Delegate addHandler = async (TReq req, XsBigDataDbContext db, HttpContext http, AuditService audit,
            IServiceProvider sp, DataScopeContext scopeCtx, CancellationToken ct) =>
        {
            if (spec.ValidateAsync is { } validateAdd && await validateAdd(db, req, null, ct) is { } dupAdd)
            {
                return Results.Ok(ApiResponse<object>.Fail(dupAdd));
            }

            if (spec.FkValidateAsync is { } fkAdd && await fkAdd(db, req, ct) is { } fkAddError)
            {
                return Results.Ok(ApiResponse<object>.Fail(fkAddError));
            }

            var entity = spec.CreateEntity(sp, req);
            entity.CreatorId = http.User.CurrentUserId;
            entity.CreateTime = Infrastructure.BeijingClock.Now;

            // 写操作目标越权兜底:目标基地不在允许集 → 404(不回业务文案,不泄露目标存在性)
            if (!await TargetInScopeAsync(spec, db, await scopeCtx.GetAsync(ct), entity, ct))
            {
                return Results.NotFound();
            }

            db.Set<TEntity>().Add(entity);
            audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, spec.AuditLabel,
                $"新增了{spec.EntityNoun} {spec.Describe(entity)}");
            await db.SaveChangesAsync(ct);

            return Results.Ok(ApiResponse<int>.Ok(entity.Id, "新增成功"));
        };

        group.MapPost("/", addHandler).RequirePermission($"{spec.PermissionPrefix}:add")
            .ProducesEnvelope<int>()
            .AddIdempotencyKey();

        // 编辑(Delegate 形态,理由同新增)
        Delegate editHandler = async (int id, TReq req, XsBigDataDbContext db, HttpContext http, AuditService audit,
            IServiceProvider sp, DataScopeContext scopeCtx, CancellationToken ct) =>
        {
            var dataScope = await scopeCtx.GetAsync(ct);

            // 范围谓词直接进查询:允许集外资源与不存在同形返回(不泄露存在性)
            IQueryable<TEntity> loadQuery = db.Set<TEntity>().Where(e => e.Id == id);
            if (spec.BasePath is { } editBasePath && dataScope.ToPredicate(editBasePath) is { } inScopeEdit)
            {
                loadQuery = loadQuery.Where(inScopeEdit);
            }

            var entity = await loadQuery.FirstOrDefaultAsync(ct);
            if (entity is null)
            {
                return Results.Ok(ApiResult.Fail($"{spec.EntityNoun}不存在"));
            }

            if (spec.ValidateAsync is { } validateEdit && await validateEdit(db, req, id, ct) is { } dupEdit)
            {
                return Results.Ok(ApiResult.Fail(dupEdit));
            }

            if (spec.FkValidateAsync is { } fkEdit && await fkEdit(db, req, ct) is { } fkEditError)
            {
                return Results.Ok(ApiResult.Fail(fkEditError));
            }

            spec.ApplyEntity(sp, entity, req);

            // 编辑可把实体迁出允许集(改挂其他基地的通讯设备等),按最终外键校验目标归属
            if (!await TargetInScopeAsync(spec, db, dataScope, entity, ct))
            {
                return Results.NotFound();
            }

            audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, spec.AuditLabel,
                $"编辑了{spec.EntityNoun} {spec.Describe(entity)}");
            await db.SaveChangesAsync(ct);

            return Results.Ok(ApiResult.Ok("保存成功"));
        };

        group.MapPut("/{id:int}", editHandler).RequirePermission($"{spec.PermissionPrefix}:edit")
            .ProducesEnvelope();

        // 启用/禁用(只挂 enable 权限,禁用时补校验 disable 权限——与收敛前手写端点一致)
        if (spec.DisablePermission is not null)
        {
            async Task<IResult> SetStateAsync(
                int id, SetStateRequest req, XsBigDataDbContext db, HttpContext http, AuditService audit,
                DataScopeContext scopeCtx, CancellationToken ct)
            {
                // 禁用按请求内容补校验 disable 权限(M-9:程序性校验收进 PermissionExtensions,端点不再碰 IAuthorizationService)
                if (!req.State && !await http.HasPermissionAsync(spec.DisablePermission))
                {
                    return Results.Forbid();
                }

                var dataScope = await scopeCtx.GetAsync(ct);
                IQueryable<TEntity> loadQuery = db.Set<TEntity>().Where(e => e.Id == id);
                if (spec.BasePath is { } stateBasePath && dataScope.ToPredicate(stateBasePath) is { } inScopeState)
                {
                    loadQuery = loadQuery.Where(inScopeState);
                }

                var entity = await loadQuery.FirstOrDefaultAsync(ct);
                if (entity is null)
                {
                    return Results.Ok(ApiResult.Fail($"{spec.EntityNoun}不存在"));
                }

                entity.State = req.State;
                audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, spec.AuditLabel,
                    $"{(req.State ? "启用" : "禁用")}了{spec.EntityNoun} {spec.Describe(entity)}");
                await db.SaveChangesAsync(ct);

                return Results.Ok(ApiResult.Ok(req.State ? "已启用" : "已禁用"));
            }

            group.MapPut("/{id:int}/state", SetStateAsync).RequirePermission($"{spec.PermissionPrefix}:enable")
                .ProducesEnvelope();
        }

        // 删除
        async Task<IResult> DeleteAsync(
            int id, XsBigDataDbContext db, HttpContext http, AuditService audit,
            DataScopeContext scopeCtx, CancellationToken ct)
        {
            var dataScope = await scopeCtx.GetAsync(ct);
            IQueryable<TEntity> loadQuery = db.Set<TEntity>().Where(e => e.Id == id);
            if (spec.BasePath is { } deleteBasePath && dataScope.ToPredicate(deleteBasePath) is { } inScopeDelete)
            {
                loadQuery = loadQuery.Where(inScopeDelete);
            }

            var entity = await loadQuery.FirstOrDefaultAsync(ct);
            if (entity is null)
            {
                return Results.Ok(ApiResult.Fail($"{spec.EntityNoun}不存在"));
            }

            if (spec.DeleteGuardAsync is { } guard && await guard(db, id, ct) is { } denied)
            {
                return Results.Ok(ApiResult.Fail(denied));
            }

            db.Set<TEntity>().Remove(entity);
            audit.Enqueue(http.User.CurrentUserId, http.User.CurrentUserName, spec.AuditLabel,
                $"删除了{spec.EntityNoun} {spec.Describe(entity)}");
            await db.SaveChangesAsync(ct);

            return Results.Ok(ApiResult.Ok("删除成功"));
        }

        group.MapDelete("/{id:int}", DeleteAsync).RequirePermission($"{spec.PermissionPrefix}:delete")
            .ProducesEnvelope();

        return app;
    }

    /// <summary>
    /// 唯一性查重(新增/编辑共用):命中冲突条件返回错误消息,否则 null。
    /// excludeId 为编辑时的自身主键(新增传 null);conflict 表达式须可翻译为 SQL。
    /// </summary>
    public static async Task<string?> CheckDuplicateAsync<TEntity>(
        IQueryable<TEntity> query, Expression<Func<TEntity, bool>> conflict, string message, CancellationToken ct)
        where TEntity : class
        => await query.AnyAsync(conflict, ct) ? message : null;

    /// <summary>
    /// 写操作目标归属校验:BasePath 台账经 ResolveBaseAsync 解析目标基地,
    /// 非全域用户目标越权(或归属解析不出,如直连设备)→ false,上层回 404。
    /// </summary>
    private static async Task<bool> TargetInScopeAsync<TEntity, TRow, TReq>(
        LedgerSpec<TEntity, TRow, TReq> spec, XsBigDataDbContext db, DataScope dataScope, TEntity entity, CancellationToken ct)
        where TEntity : class, ILedgerEntity
        where TReq : class
    {
        if (spec.BasePath is null || spec.ResolveBaseAsync is not { } resolve)
        {
            return true;
        }

        return dataScope.CanWrite(await resolve(db, entity, ct));
    }
}
