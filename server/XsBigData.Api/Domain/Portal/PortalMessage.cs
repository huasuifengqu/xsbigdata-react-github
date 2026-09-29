namespace XsBigData.Api.Domain.Portal;

/// <summary>留言发送方(线程模型:同一 user_id 的所有消息构成一条咨询线程)。</summary>
public enum PortalMessageSender
{
    /// <summary>咨询人(门户用户)。</summary>
    User = 0,

    /// <summary>管理端客服。</summary>
    Staff = 1,

    /// <summary>门户专家(level=Expert)。</summary>
    Expert = 2,
}

/// <summary>
/// 门户咨询留言(源表 ws_customer_msg,370 行,全门户最大使用证据;方案 §五-⑥)。
/// 线程 = 同一 user_id 的全部消息;双方各自有已读标记,未读数驱动门户角标与管理端队列。
/// 老表的图片/语音消息(textType 1/2)不迁,仅文本。
/// </summary>
public class PortalMessage
{
    public int Id { get; set; }

    /// <summary>咨询人(门户账号,线程所有者)。</summary>
    public int UserId { get; set; }

    public PortalMessageSender Sender { get; set; } = PortalMessageSender.User;

    /// <summary>发送人显示名(Staff=客服名/Expert=专家名;User 行可空,前端按身份渲染)。</summary>
    public string? SenderName { get; set; }

    /// <summary>消息文本(纯文本,模板插值自动转义)。</summary>
    public required string Content { get; set; }

    /// <summary>咨询人是否已读(Staff/Expert 行专用)。</summary>
    public bool ReadByUser { get; set; }

    /// <summary>处理端是否已读(User 行专用)。</summary>
    public bool ReadByStaff { get; set; }

    public DateTime CreateTime { get; set; }

    /// <summary>老库 ws_customer_msg.Id(Migrator 溯源;textType 非文本的行不迁)。</summary>
    public long? LegacyId { get; set; }
}
