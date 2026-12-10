namespace XsBigData.Api.Domain.Portal;

/// <summary>
/// 门户上传登记状态(审查修复 2026-12-10 P2-2)。
/// 上传从"先查已用、再落盘、最后插库"改为"原子预留额度 → 落临时文件 → 发布 → 确认登记",
/// 状态列区分预留中与已完成,让并发上传不能基于同一份旧用量双双通过配额检查,
/// 也让读取端只认已完成行(预留中的文件尚未发布,本就不该可见)。
/// </summary>
public enum PortalDocFileState
{
    /// <summary>已预留额度、文件尚未发布(临时位置写入中)。占配额,不对外可见。</summary>
    Reserved = 0,

    /// <summary>文件已发布、登记确认完成。计入配额,对外可见。</summary>
    Completed = 1,
}

/// <summary>
/// 门户文档附件归属(FIX-06,R6 复审落地):/portal-files/docs/** 的每份申报/验收材料
/// 在上传时登记归属(上传者 = 门户账号),PortalDocsAccessGate 据此逐文件校验——
/// 此前"任意门户会话即可凭 URL 互访他人材料"的横向越权自此闭合。
/// 2026-09-28(A3):图片位(/portal-files 根,匿名能力 URL)上传同样登记本表并计入
/// 每用户存储配额——图片此前无归属登记,是唯一没有总量闸的写路径,单账号可低速灌盘。
/// 门禁只匹配 docs 前缀,图片行不影响其判定;图片访问模型仍为"GUID 能力 URL 无鉴权伺服"的
/// 设计取舍(枚举不现实、扩展名白名单排除 html/svg)。
/// 2026-12-10(P2-2):新增状态列与预留语义——配额在预留阶段即原子占用,
/// 读取端只认 <see cref="PortalDocFileState.Completed"/>,预留行由对账任务回收。
/// </summary>
public class PortalDocFile
{
    public long Id { get; set; }

    /// <summary>站点内访问 URL(如 /portal-files/docs/202609/xxx.pdf),唯一;门禁按全等匹配请求路径。</summary>
    public required string Url { get; set; }

    /// <summary>上传者(门户账号 id;Restrict 兜底,删号由业务层先行处理其材料)。</summary>
    public int OwnerUserId { get; set; }

    /// <summary>
    /// 文件字节数(配额累计用)。启用本列前上传的历史行恒为 0——不参与配额统计,
    /// 存量体量有限(文档另有申报流程闸),不做回填。
    /// </summary>
    public long SizeBytes { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>
    /// 登记状态(审查修复 2026-12-10 P2-2)。历史行由迁移回填为
    /// <see cref="PortalDocFileState.Completed"/>——它们都是已发布完成的存量文件。
    /// </summary>
    public PortalDocFileState State { get; set; } = PortalDocFileState.Reserved;

    /// <summary>
    /// 预留文件路径(相对暂存目录),供对账任务在预留超时后清理临时文件。
    /// 仅 <see cref="PortalDocFileState.Reserved"/> 行有值;已完成行恒为 null。
    /// </summary>
    public string? TempPath { get; set; }
}
