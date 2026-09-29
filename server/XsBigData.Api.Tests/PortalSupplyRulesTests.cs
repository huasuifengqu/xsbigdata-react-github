using Xunit;
using XsBigData.Api.Features.Portal;

namespace XsBigData.Api.Tests;

/// <summary>门户供需图片位业务规则(纯函数)。</summary>
public class PortalSupplyRulesTests
{
    [Fact]
    public void 空图片_通过()
    {
        Assert.Null(PortalSupplyRules.CheckImages(null));
        Assert.Null(PortalSupplyRules.CheckImages(""));
    }

    [Fact]
    public void 本站上传路径_通过()
    {
        // 审查 XS-SEC-10:上传接口产出为 {yyyyMM}/{Guid:N}{ext},样例对齐真实形状
        var images = $"{PortalSupplyRules.ImagePathPrefix}202609/{Guid.NewGuid():N}.jpg,{PortalSupplyRules.ImagePathPrefix}202609/{Guid.NewGuid():N}.webp";
        Assert.Null(PortalSupplyRules.CheckImages(images));
    }

    [Fact]
    public void docs子目录或非图片扩展名_拒绝()
    {
        // 审查 XS-SEC-10:文档 URL 不得进图片位(即使前缀合法)
        Assert.NotNull(PortalSupplyRules.CheckImages($"{PortalSupplyRules.ImagePathPrefix}docs/{Guid.NewGuid():N}.pdf"));
        Assert.NotNull(PortalSupplyRules.CheckImages($"{PortalSupplyRules.ImagePathPrefix}202609/{Guid.NewGuid():N}.pdf"));
        Assert.NotNull(PortalSupplyRules.CheckImages($"{PortalSupplyRules.ImagePathPrefix}202609/abc.jpg"));
        Assert.NotNull(PortalSupplyRules.CheckImages($"{PortalSupplyRules.ImagePathPrefix}../../appsettings.json"));
    }

    [Fact]
    public void 超过上限_拒绝()
    {
        var images = string.Join(',', Enumerable.Repeat($"{PortalSupplyRules.ImagePathPrefix}202609/a.jpg", PortalSupplyRules.MaxImages + 1));
        var verdict = PortalSupplyRules.CheckImages(images);
        Assert.NotNull(verdict);
        Assert.Contains("最多", verdict);
    }

    [Fact]
    public void 外链或伪协议_拒绝()
    {
        Assert.NotNull(PortalSupplyRules.CheckImages("https://evil.example.com/a.jpg"));
        Assert.NotNull(PortalSupplyRules.CheckImages("javascript:alert(1)"));
        Assert.NotNull(PortalSupplyRules.CheckImages("/uploads/../appsettings.json"));
    }

    [Fact]
    public void 文档_空附件_通过()
    {
        Assert.Null(PortalSupplyRules.CheckDocuments(null));
        Assert.Null(PortalSupplyRules.CheckDocuments(""));
    }

    [Fact]
    public void 文档_本站上传路径_通过()
    {
        // 对齐 UploadDocumentAsync 真实产出:/portal-files/docs/{yyyyMM}/{Guid:N}{pdf|doc|docx}
        var docs = $"/portal-files/docs/202609/{Guid.NewGuid():N}.pdf,/portal-files/docs/202610/{Guid.NewGuid():N}.docx";
        Assert.Null(PortalSupplyRules.CheckDocuments(docs));
    }

    [Fact]
    public void 文档_外链或图片或非法形状_拒绝()
    {
        Assert.NotNull(PortalSupplyRules.CheckDocuments("https://evil.example.com/a.pdf"));
        Assert.NotNull(PortalSupplyRules.CheckDocuments("javascript:alert(1)"));
        // 图片位 URL 不是合法附件(防止把公开图片塞进附件位)
        Assert.NotNull(PortalSupplyRules.CheckDocuments($"/portal-files/202609/{Guid.NewGuid():N}.jpg"));
        Assert.NotNull(PortalSupplyRules.CheckDocuments($"/portal-files/docs/202609/{Guid.NewGuid():N}.jpg"));
        Assert.NotNull(PortalSupplyRules.CheckDocuments($"/portal-files/docs/202609/abc.pdf"));
    }

    [Fact]
    public void 文档_超过上限_拒绝()
    {
        var docs = string.Join(',', Enumerable.Repeat("/portal-files/docs/202609/a.pdf", PortalSupplyRules.MaxDocuments + 1));
        var verdict = PortalSupplyRules.CheckDocuments(docs);
        Assert.NotNull(verdict);
        Assert.Contains("最多", verdict);
    }
}
