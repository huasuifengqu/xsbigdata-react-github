namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 列表分页入参钳制:page 下限 1,pageSize 上限可配(默认 100),防止负偏移 500 与整表物化。
/// </summary>
public static class Paging
{
    public const int DefaultMaxPageSize = 100;

    /// <summary>
    /// 安全审查 P4(2026-09-12):门户列表 page 上界——门户分页此前只有 Math.Max(1, page),
    /// page 可被推到极大值,(page-1)*pageSize 的巨大 Skip 在 PG 上是昂贵的空扫描;
    /// 上界按最大 pageSize 50 × 1000 页 = 5 万行偏移封顶,门户真实数据量远达不到。
    /// </summary>
    public const int MaxPortalPage = 1000;

    public static void Clamp(ref int page, ref int pageSize, int maxPageSize = DefaultMaxPageSize)
    {
        if (page < 1)
        {
            page = 1;
        }

        if (pageSize < 1)
        {
            pageSize = 1;
        }
        else if (pageSize > maxPageSize)
        {
            pageSize = maxPageSize;
        }
    }
}
