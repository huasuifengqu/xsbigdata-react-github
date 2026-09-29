namespace XsBigData.Api.Domain.Portal;

/// <summary>
/// 门户文章(源表 ws_article_tbl 22 行 + ws_art_content_tbl 正文,合并为一表;方案 §4.2 新表命名去 ws_ 痕迹)。
/// 安全红线(方案 §4.2"输出全量 sanitize"):ContentHtml 必须在写入侧(管理端保存接口/导入管道)
/// 完成服务端消毒后落库,公开读端点原样输出——门户匿名面不做二次过滤的兜底假设。
/// </summary>
public class PortalArticle
{
    public int Id { get; set; }

    public int CategoryId { get; set; }

    public required string Title { get; set; }

    /// <summary>摘要(列表/首页双栏展示;空则前端截取)。</summary>
    public string? Summary { get; set; }

    /// <summary>正文富文本(服务端 sanitize 后的 HTML,契约红线见类注释)。</summary>
    public string ContentHtml { get; set; } = string.Empty;

    /// <summary>来源(如"锡山区农业农村局")。</summary>
    public string? Source { get; set; }

    /// <summary>发布时间(列表与首页按其倒序)。</summary>
    public DateTime PublishedAt { get; set; }

    /// <summary>下线开关(公开读只出 Visible 行)。</summary>
    public bool Visible { get; set; } = true;

    public int? CreatorId { get; set; }

    public DateTime CreateTime { get; set; }

    public DateTime UpdateTime { get; set; }

    /// <summary>老库 ws_article_tbl.ID(Migrator 一次性导入溯源)。</summary>
    public long? LegacyId { get; set; }

    public PortalCategory? Category { get; set; }
}
