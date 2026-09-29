namespace XsBigData.Api.Domain.Portal;

/// <summary>
/// 门户栏目(源表 ws_category_tbl,11 行;方案 §五-A:栏目树一处来源,顶栏菜单与列表页共用)。
/// 栏目可见性由数据行 Visible 控制,不再像老前端写死 catNum 判断。
/// </summary>
public class PortalCategory
{
    public int Id { get; set; }

    /// <summary>栏目名(顶栏展示)。</summary>
    public required string Name { get; set; }

    /// <summary>频道标识(news/policy/...),前端路由映射与列表查询共用,唯一。</summary>
    public required string Slug { get; set; }

    public int SortOrder { get; set; }

    public bool Visible { get; set; } = true;

    /// <summary>老库 ws_category_tbl.ID(Migrator 一次性导入溯源)。</summary>
    public long? LegacyId { get; set; }
}
