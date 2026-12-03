using Ganss.Xss;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户文章富文本消毒器(安全审查 H-5,2026-09-10)。写入侧消毒的执行者在老库导入管道,
/// 不在本仓可见范围内——"写入侧记得转义"是脆弱的单点约定,故读出口强制消毒作纵深防御:
/// 即便导入原样落库老库富文本,存储型 XSS 也在出库前被中和。
/// 白名单按门户文章实际形态收敛(段落/标题/列表/表格/图片/链接), scheme 只留 http/https
/// (阻断 javascript:/data:),不留 style/事件属性。
/// </summary>
public sealed class PortalHtmlSanitizer
{
    private readonly HtmlSanitizer sanitizer = Create();

    /// <summary>线程安全(HtmlSanitizer 的 Sanitize 无共享可变状态,单例复用)。</summary>
    public string Sanitize(string html) => sanitizer.Sanitize(html ?? string.Empty);

    private static HtmlSanitizer Create()
    {
        var s = new HtmlSanitizer();
        s.AllowedTags.Clear();
        s.AllowedTags.UnionWith(
        [
            "p", "br", "hr", "b", "strong", "i", "em", "u",
            "ul", "ol", "li",
            "a", "img",
            "h1", "h2", "h3", "h4",
            "blockquote", "pre", "code",
            "table", "thead", "tbody", "tr", "td", "th",
        ]);
        s.AllowedAttributes.Clear();
        s.AllowedAttributes.UnionWith(["href", "src", "alt", "title", "colspan", "rowspan"]);
        // 标签/属性都先 Clear 再白名单,协议同样不能只在默认集上叠加——库升级带来的默认集漂移
        // (2026-11 HtmlSanitizer 9→10)才不会被静默继承
        s.AllowedSchemes.Clear();
        s.AllowedSchemes.UnionWith(["http", "https"]);
        return s;
    }
}
