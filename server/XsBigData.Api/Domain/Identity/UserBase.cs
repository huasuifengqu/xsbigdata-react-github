using XsBigData.Api.Domain.Archive;

namespace XsBigData.Api.Domain.Identity;

/// <summary>
/// 用户↔基地关联:按基地数据范围的唯一来源(还原老版"按单位圈数据"能力)。
/// 非全域用户仅可见关联基地的业务数据;全域判定在 Role.DataScopeAll,与本表无关。
/// </summary>
public class UserBase
{
    public int UserId { get; set; }

    public int BaseId { get; set; }

    public User? User { get; set; }

    public Base? Base { get; set; }
}
