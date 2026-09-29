namespace XsBigData.Api.Domain.Device;

/// <summary>
/// 设备台账实体共性契约(M-2):泛型 CRUD 骨架 LedgerCrud 需要的公共访问面——
/// 清单排序(SortOrder/Id)、启停(State)、审计字段(创建人/创建时间)。
/// EF 实体实现接口不影响映射;六类台账(传感器/录像机/摄像头/通讯机/控制设备/设备型号)实现本接口即可接入泛型 CRUD。
/// </summary>
public interface ILedgerEntity
{
    /// <summary>主键。</summary>
    int Id { get; }

    /// <summary>显示名(审计文案)。</summary>
    string Name { get; }

    /// <summary>启用状态(state 端点改写,清单页可过滤)。</summary>
    bool State { get; set; }

    /// <summary>排序号(清单页固定 SortOrder 升序、Id 降序)。</summary>
    int SortOrder { get; set; }

    /// <summary>创建人(新增时由骨架回填当前用户)。</summary>
    int? CreatorId { get; set; }

    /// <summary>创建时间(新增时由骨架回填)。</summary>
    DateTime CreateTime { get; set; }
}
