using XsBigData.Api.Features.Portal;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>管理端纯文本 → 展示 HTML(门户公示正文):转义 + 分段,富文本红线的数据入口。
/// HtmlEncoder.Default 的安全名单不含 CJK(转数字实体,浏览器等值渲染),含中文断言仅验证转义事实。</summary>
public class PortalHtmlTextTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void 空文本输出空串(string? text)
    {
        Assert.Equal(string.Empty, PortalHtmlText.FromPlainText(text));
    }

    [Fact]
    public void 单段文本包p标签()
    {
        Assert.Equal("<p>hello</p>", PortalHtmlText.FromPlainText("hello"));
    }

    [Fact]
    public void 空行分段逐段包p标签()
    {
        var html = PortalHtmlText.FromPlainText("first\r\n\r\nsecond");
        Assert.Equal("<p>first</p><p>second</p>", html);
    }

    [Fact]
    public void 段内换行转br标签()
    {
        Assert.Equal("<p>a<br />b</p>", PortalHtmlText.FromPlainText("a\nb"));
    }

    [Fact]
    public void html敏感字符被转义无法注入标签()
    {
        var html = PortalHtmlText.FromPlainText("<script>alert(1)</script>");
        Assert.DoesNotContain("<script>", html);
        Assert.Contains("&lt;script&gt;", html);
    }

    [Fact]
    public void 属性注入向量同样被转义()
    {
        var html = PortalHtmlText.FromPlainText("<img src=x onerror=alert(1)>");
        Assert.DoesNotContain("<img", html);
        Assert.Contains("&lt;img", html);
    }

    [Fact]
    public void 段间多余空行被折叠()
    {
        // TrimEntries + RemoveEmptyEntries:连续空行不产生空 p 标签
        var html = PortalHtmlText.FromPlainText("a\n\n\n\nb");
        Assert.Equal("<p>a</p><p>b</p>", html);
    }

    [Fact]
    public void 中文内容以数字实体转义且不含裸标签()
    {
        // HtmlEncoder.Default 安全名单不含 CJK——转数字实体属预期行为(浏览器等值渲染)
        var html = PortalHtmlText.FromPlainText("第一段");
        Assert.StartsWith("<p>&#", html);
        Assert.EndsWith("</p>", html);
        Assert.DoesNotContain("第一段", html);
    }
}
