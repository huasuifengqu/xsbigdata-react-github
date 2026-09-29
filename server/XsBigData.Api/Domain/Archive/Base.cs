using XsBigData.Api.Domain.Identity;

namespace XsBigData.Api.Domain.Archive;

/// <summary>
/// 基地档案(原老系统 7 家单位,去租户化后降级为归属档案顶层,大屏分组粒度)。
/// </summary>
public class Base
{
    public int Id { get; set; }

    public required string Name { get; set; }

    public string? Address { get; set; }

    public string? Contact { get; set; }

    public string? Phone { get; set; }

    public string? BriefIntro { get; set; }

    /// <summary>主导产业(粮油/蔬菜/茶果/花卉/水产/种业/中药,产业子页按此过滤本基地设备;可空 = 未分类)。</summary>
    public string? Industry { get; set; }

    /// <summary>启用状态(false = 禁用,不再出现在下拉与统计中)。</summary>
    public bool State { get; set; } = true;

    public int SortOrder { get; set; }

    public string? Memo { get; set; }

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    public List<Plot> Plots { get; set; } = [];

    public List<UserBase> UserBases { get; set; } = [];
}
