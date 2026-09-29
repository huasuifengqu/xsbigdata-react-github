using Xunit;
using XsBigData.Api.Features.Portal;

namespace XsBigData.Api.Tests;

/// <summary>
/// 门户文章读出口消毒(安全审查 H-5,2026-09-10):白名单标签/属性 + scheme 只留 http/https。
/// 这是"存储型 XSS 出库前中和"红线的执行者,用例即契约——老库导入管道若原样落库恶意富文本,
/// 以下形态在读取侧必须被拆除。
/// </summary>
public class PortalHtmlSanitizerTests
{
    private readonly PortalHtmlSanitizer sanitizer = new();

    [Fact]
    public void 事件处理器属性_被拆除()
    {
        var output = sanitizer.Sanitize("""<p>正常段落</p><img src="x" onerror="alert(1)">""");
        Assert.DoesNotContain("onerror", output, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("<p>正常段落</p>", output);
    }

    [Fact]
    public void script与style标签_整体拆除()
    {
        var output = sanitizer.Sanitize(
            """<script>alert(1)</script><p>a</p><style>body{}</style><b>b</b>""");
        Assert.DoesNotContain("alert", output, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<style", output, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("<b>b</b>", output);
    }

    [Fact]
    public void javascript与data伪协议_被阻断()
    {
        var js = sanitizer.Sanitize("""<a href="javascript:alert(1)">x</a>""");
        Assert.DoesNotContain("javascript:", js, StringComparison.OrdinalIgnoreCase);

        var data = sanitizer.Sanitize("""<img src="data:text/html;base64,PHNjcmlwdD4=">""");
        Assert.DoesNotContain("data:", data, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void iframe_object_embed_等危险容器_被拆除()
    {
        var output = sanitizer.Sanitize(
            """<iframe src="https://evil.example"></iframe><object data="x"></object><embed src="x"><p>ok</p>""");
        Assert.DoesNotContain("<iframe", output, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<object", output, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<embed", output, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("<p>ok</p>", output);
    }

    [Fact]
    public void 正常富文本_保留()
    {
        var html = """
            <h2>标题</h2><p>段落,内含<b>加粗</b>与<i>斜体</i>。</p>
            <ul><li>要点一</li><li>要点二</li></ul>
            <table><tr><td colspan="2">单元格</td></tr></table>
            <blockquote>引用</blockquote>
            <a href="https://www.example.com" title="外链">链接</a>
            <img src="/portal-files/202609/abc.png" alt="图">
            """;
        var output = sanitizer.Sanitize(html);
        Assert.Contains("<h2>标题</h2>", output);
        Assert.Contains("<b>加粗</b>", output);
        Assert.Contains("<li>要点一</li>", output);
        Assert.Contains("colspan", output);
        Assert.Contains("href=\"https://www.example.com\"", output);
        Assert.Contains("/portal-files/202609/abc.png", output);
    }

    [Fact]
    public void null或空输入_不抛异常()
    {
        Assert.Equal(string.Empty, sanitizer.Sanitize(null!));
        Assert.Equal(string.Empty, sanitizer.Sanitize(string.Empty));
    }
}
