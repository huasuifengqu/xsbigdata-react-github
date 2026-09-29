using System.Text.Encodings.Web;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 管理端录入文本 → 展示 HTML(门户公示正文用):纯文本按空行分段、逐段转义后包 p 标签——
/// 管理端不引入富文本编辑器(管理端方案 §八-2 同口径),contentHtml 红线(服务端消毒后落库)由此保证。
/// </summary>
public static class PortalHtmlText
{
    public static string FromPlainText(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return string.Empty;
        }

        var paragraphs = text.Replace("\r\n", "\n")
            .Split("\n\n", StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        // 逐行转义后以 <br /> 连接——先 Encode 再 Replace("\n") 的旧写法是死代码:
        // HtmlEncoder 已把换行转成 &#xA;,后续替换永远匹配不到(2026-09-29 批次 A 用例暴露)
        return string.Join(string.Empty, paragraphs
            .Select(p => $"<p>{string.Join("<br />", p.Split('\n').Select(HtmlEncoder.Default.Encode))}</p>"));
    }
}
