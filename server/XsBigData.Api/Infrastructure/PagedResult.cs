namespace XsBigData.Api.Infrastructure;

/// <summary>分页载荷。PageSize = 钳制后实际生效页大小(审查 X-5:前端请求 200 实得 100 的
/// 静默钳制可观测;缺省 0 = 非分页构建路径未上报)。</summary>
public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Total, int PageSize = 0);
