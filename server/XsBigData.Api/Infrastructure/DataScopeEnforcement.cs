namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 端点元数据标记(审查修复 2026-10-07 A-1):该端点已在查询链挂按基地数据范围过滤
/// (<see cref="DataScope.ToPredicate{T}"/> 谓词 / AlertScopeFilter 归属链 / 写操作 CanWrite·ScopeAll 兜底)。
/// 纯架构标记,不参与运行时行为;授权面有 EndpointAuthorizationScanTests 默认拒绝扫描,
/// 数据范围面以此标记 + DataScopeEnforcementScanTests 三重扫描补上同款兜底——
/// 消费带基地归属实体的端点漏挂过滤谓词时 CI 红灯。
/// </summary>
public sealed class DataScopeEnforcedMarker;

/// <summary>数据范围标记的统一挂接扩展(扫描断言只认本扩展挂入的标记)。</summary>
public static class DataScopeEnforcementExtensions
{
    /// <summary>
    /// 给端点挂数据范围已接线标记(见 <see cref="DataScopeEnforcedMarker"/>)。
    /// 用法:.RequirePermission(...).WithDataScopeEnforced()——凡手写查询链含范围谓词的端点逐个挂;
    /// LedgerCrud 泛型骨架按 spec.BasePath 在组级一处条件挂,五类台账端点随之继承。
    /// 对 <see cref="Microsoft.AspNetCore.Routing.RouteGroupBuilder"/> 同样适用(组级元数据流入组内全部端点)。
    /// </summary>
    public static TBuilder WithDataScopeEnforced<TBuilder>(this TBuilder builder)
        where TBuilder : IEndpointConventionBuilder
    {
        builder.Add(endpoint => endpoint.Metadata.Add(new DataScopeEnforcedMarker()));
        return builder;
    }
}
