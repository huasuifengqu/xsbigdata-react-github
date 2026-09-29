using System.Linq.Expressions;
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 按基地数据范围的判定结果(每请求由 <see cref="DataScopeContext"/> 解析一次并缓存)。
/// <see cref="ToPredicate{T}"/> 是过滤语义的唯一实现:清单过滤、详情/写操作越权兜底共用同一谓词。
/// </summary>
public sealed record DataScope(int UserId, bool ScopeAll, IReadOnlySet<int> AllowedBaseIds, int? CurrentBaseId)
{
    // 审查 N-22(2026-09-09):排序后的关联基地集,实例级缓存一份——原每请求每谓词都 OrderBy+ToList
    // 特性利用审查 #20(2026-09-10):显式后备字段改 C# 14 field 关键字,少一个成员、语义内聚
    private List<int> SortedAllowedBaseIds => field ??= [.. AllowedBaseIds.OrderBy(x => x)];

    private static readonly IReadOnlySet<int> EmptyIds = new EmptyIdSet();

    /// <summary>未认证时的拒绝一切范围(非全域 + 空关联 = 空集语义,防止意外放行)。</summary>
    public static DataScope DenyAll { get; } = new(0, false, EmptyIds, null);

    /// <summary>当前基地 claim 指向的基地必须在可选集内,非法(被移除关联/基地禁用)回落 null(合并视图)。</summary>
    public static int? ParseCurrentBaseClaim(string? claimValue, IReadOnlySet<int> selectableBaseIds) =>
        int.TryParse(claimValue, out var id) && selectableBaseIds.Contains(id) ? id : null;

    /// <summary>
    /// 过滤谓词(权威语义,与改造计划一致):
    ///   全域 + 未选基地 → 不过滤(null);全域 + 已选 → baseId == 当前;
    ///   非全域 + 无关联 → 恒 false(空集,不是 403);
    ///   非全域 + 未选 → baseId ∈ 关联集;非全域 + 已选 → baseId == 当前(切换端点已校验)。
    /// </summary>
    /// <param name="basePath">
    /// 实体 → 基地 id 的字段表达式,形如 c =&gt; (int?)c.CommDevice!.BaseId。
    /// 顶层显式 (int?) 转换是约定:剥离后得到非空 int 身体,Contains 才能翻译成 IN/= ANY;
    /// 导航未挂时 SQL 侧为 NULL,任何比较均为 false——"无归属即不可见"。
    /// </param>
    /// <returns>null 表示不加过滤;调用方直接跳过 Where。</returns>
    public Expression<Func<T, bool>>? ToPredicate<T>(Expression<Func<T, int?>> basePath)
    {
        var parameter = Expression.Parameter(typeof(T), "x");
        var body = new SwapParameterVisitor(basePath.Parameters[0], parameter).Visit(basePath.Body)!;
        if (body is UnaryExpression { NodeType: ExpressionType.Convert } convert
            && Nullable.GetUnderlyingType(convert.Type) == convert.Operand.Type)
        {
            body = convert.Operand;
        }

        if (ScopeAll)
        {
            return CurrentBaseId is { } current ? EqualsConstant<T>(parameter, body, current) : null;
        }

        if (AllowedBaseIds.Count == 0)
        {
            return Expression.Lambda<Func<T, bool>>(Expression.Constant(false), parameter);
        }

        if (CurrentBaseId is { } selected)
        {
            return EqualsConstant<T>(parameter, body, selected);
        }

        if (body.Type != typeof(int))
        {
            throw new InvalidOperationException(
                "BasePath 须以 (int?) 转换的非空 int 归属字段收尾(如 c => (int?)c.CommDevice!.BaseId),否则集合过滤无法翻译");
        }

        // 审查 N-22(2026-09-09):排序结果缓存成字段——原每请求每谓词都 OrderBy+ToList 一次,
        // 且 List 装进 Expression.Constant 不利查询计划缓存命中
        var contains = typeof(List<int>).GetMethod(nameof(List<int>.Contains), [typeof(int)])!;
        var inSet = Expression.Call(
            Expression.Constant(SortedAllowedBaseIds, typeof(List<int>)), contains, body);
        return Expression.Lambda<Func<T, bool>>(inSet, parameter);
    }

    /// <summary>
    /// 目标归属基地是否可写:全域用户不受限;非全域仅限关联集。
    /// 归属解析不出(null,如直连设备)对非全域等同不可写——否则可造出自己看不见的越范围资源。
    /// </summary>
    public bool CanWrite(int? targetBaseId) => ScopeAll || (targetBaseId is { } id && AllowedBaseIds.Contains(id));

    private static Expression<Func<T, bool>> EqualsConstant<T>(ParameterExpression parameter, Expression body, int value) =>
        Expression.Lambda<Func<T, bool>>(Expression.Equal(body, Expression.Constant(value)), parameter);

    private sealed class SwapParameterVisitor(ParameterExpression from, ParameterExpression to) : ExpressionVisitor
    {
        protected override Expression VisitParameter(ParameterExpression node) =>
            node == from ? to : base.VisitParameter(node);
    }

    /// <summary>零分配的空集(只读;语义上"非全域 + 无关联 = 空集")。</summary>
    private sealed class EmptyIdSet : IReadOnlySet<int>
    {
        public int Count => 0;

        public bool Contains(int item) => false;

        public IEnumerator<int> GetEnumerator() => Enumerable.Empty<int>().GetEnumerator();

        System.Collections.IEnumerator System.Collections.IEnumerable.GetEnumerator() => GetEnumerator();

        public bool IsProperSubsetOf(IEnumerable<int> other) => true;

        public bool IsProperSupersetOf(IEnumerable<int> other) => false;

        public bool IsSubsetOf(IEnumerable<int> other) => true;

        public bool IsSupersetOf(IEnumerable<int> other) => false;

        public bool Overlaps(IEnumerable<int> other) => false;

        public bool SetEquals(IEnumerable<int> other) => !other.Any();
    }
}

/// <summary>
/// 按基地数据范围:每请求惰性解析一次(Scoped 缓存),各业务模块查询前取用。
/// 解析口径:
///   ScopeAll = 任一启用角色勾了 DataScopeAll,或内置 admin(与 PrincipalPermissions 超管口径一致);
///   AllowedBaseIds = UserBase 全部关联(含基地被禁用——过滤看授权事实,可选集另按启用收窄);
///   CurrentBaseId = xs:base claim,必须落在可选集(非全域=关联∩启用;全域=基地存在且启用),非法回落 null。
/// </summary>
public sealed class DataScopeContext(XsBigDataDbContext db, IHttpContextAccessor http)
{
    private DataScope? _scope;

    public async Task<DataScope> GetAsync(CancellationToken ct = default)
    {
        if (_scope is { } cached)
        {
            return cached;
        }

        var principal = http.HttpContext?.User;
        _scope = principal is { Identity.IsAuthenticated: true }
            && int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)
            && userId > 0
                ? await ResolveAsync(
                    db, userId,
                    principal.FindFirstValue(AppPermissions.UsernameClaimType),
                    principal.FindFirstValue(AuthSession.BaseClaimType),
                    ct)
                : DataScope.DenyAll;
        return _scope;
    }

    private static async Task<DataScope> ResolveAsync(
        XsBigDataDbContext db, int userId, string? username, string? baseClaim, CancellationToken ct)
    {
        var scopeAll = string.Equals(username, PrincipalPermissions.BuiltInAdminName, StringComparison.Ordinal)
            || await db.UserRoles.AsNoTracking()
                .AnyAsync(ur => ur.UserId == userId && ur.Role!.State && ur.Role.DataScopeAll, ct);

        var associated = await db.UserBases.AsNoTracking()
            .Where(ub => ub.UserId == userId)
            .Select(ub => new { ub.BaseId, Enabled = ub.Base!.State })
            .ToListAsync(ct);
        var allowed = associated.Select(a => a.BaseId).ToHashSet();
        var selectable = associated.Where(a => a.Enabled).Select(a => a.BaseId).ToHashSet();

        int? current = null;
        if (scopeAll)
        {
            // 全域用户的可选集 = 全部启用基地;claim 指向禁用/不存在的基地 → 回落合并视图
            if (int.TryParse(baseClaim, out var claimedBase))
            {
                var exists = await db.Bases.AsNoTracking().AnyAsync(b => b.Id == claimedBase && b.State, ct);
                current = exists ? claimedBase : null;
            }
        }
        else
        {
            current = DataScope.ParseCurrentBaseClaim(baseClaim, selectable);
        }

        return new DataScope(userId, scopeAll, allowed, current);
    }
}
