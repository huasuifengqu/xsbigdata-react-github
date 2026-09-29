namespace XsBigData.Api.Domain.Portal;

/// <summary>
/// 门户文档附件归属(FIX-06,R6 复审落地):/portal-files/docs/** 的每份申报/验收材料
/// 在上传时登记归属(上传者 = 门户账号),PortalDocsAccessGate 据此逐文件校验——
/// 此前"任意门户会话即可凭 URL 互访他人材料"的横向越权自此闭合。
/// 2026-09-28(A3):图片位(/portal-files 根,匿名能力 URL)上传同样登记本表并计入
/// 每用户存储配额——图片此前无归属登记,是唯一没有总量闸的写路径,单账号可低速灌盘。
/// 门禁只匹配 docs 前缀,图片行不影响其判定;图片访问模型仍为"GUID 能力 URL 无鉴权伺服"的
/// 设计取舍(枚举不现实、扩展名白名单排除 html/svg)。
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
}
