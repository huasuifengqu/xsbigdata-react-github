using System.ComponentModel.DataAnnotations;
using XsBigData.Api.Domain.Portal;

namespace XsBigData.Api.Features.Portal;

/// <summary>供需发布请求(联系方式为自愿公开字段;图片经本站上传接口返回的相对路径)。</summary>
public sealed record PortalSupplyPublishRequest(
    [property: Required] PortalSupplyCategory Category,
    [property: Required, MinLength(5), MaxLength(80)] string Title = null!,
    [property: Required, MinLength(10), MaxLength(2000)] string Content = null!,
    [property: MaxLength(50)] string? ContactName = null,
    [property: Required, RegularExpression(@"^1[3-9]\d{9}$|^0\d{2,3}-?\d{7,8}$", ErrorMessage = "联系电话格式不正确")]
    string ContactPhone = null!,
    [property: MaxLength(4000)] string? Images = null);

/// <summary>供需业务规则(纯函数,单测覆盖;DataAnnotations 形状校验由框架自动 400)。</summary>
public static class PortalSupplyRules
{
    /// <summary>图片上限:免费公开面不做无限存储。</summary>
    public const int MaxImages = 6;

    /// <summary>文档附件上限(申报附件;与门户前端"最多 6 个"口径一致)。</summary>
    public const int MaxDocuments = 6;

    /// <summary>上传接口约定的站点内相对路径前缀——杜绝把任意外链/伪协议塞进图片位。</summary>
    public const string ImagePathPrefix = "/portal-files/";

    /// <summary>
    /// 图片位 URL 形状(审查 XS-SEC-10):/portal-files/{yyyyMM}/{GUID hex}{jpg|jpeg|png|webp},
    /// 拒绝 docs 子目录与文档扩展名——防申报/验收文档 URL 被塞进图片位绕开其下载头与访问门。
    /// </summary>
    public const string ImageShapePattern = @"^/portal-files/\d{6}/[0-9a-f]{32}\.(jpg|jpeg|png|webp)$";

    /// <summary>
    /// 文档附件 URL 形状:/portal-files/docs/{yyyyMM}/{GUID hex}{pdf|doc|docx},
    /// 与 PortalAttachmentEndpoints.UploadDocumentAsync 的落盘路径逐段对应;
    /// 只收本站上传接口产出,拒绝把任意外链/图片/伪协议塞进附件位。
    /// </summary>
    public const string DocumentShapePattern = @"^/portal-files/docs/\d{6}/[0-9a-f]{32}\.(pdf|doc|docx)$";

    /// <summary>返回 null = 通过;否则为可操作的错误文案。</summary>
    public static string? CheckImages(string? images)
    {
        if (string.IsNullOrWhiteSpace(images))
        {
            return null;
        }

        var list = images.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (list.Length > MaxImages)
        {
            return $"图片最多 {MaxImages} 张";
        }

        foreach (var url in list)
        {
            // 审查 XS-SEC-10:前缀之外再校验"非 docs 子目录 + 图片扩展名白名单"(ImageShapePattern)
            if (!url.StartsWith(ImagePathPrefix, StringComparison.Ordinal)
                || url.Contains("/docs/", StringComparison.Ordinal)
                || !System.Text.RegularExpressions.Regex.IsMatch(
                    url, ImageShapePattern, System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            {
                return "图片地址无效,请通过上传接口获取";
            }
        }

        return null;
    }

    /// <summary>申报/验收文档附件校验(与 CheckImages 同构):null = 通过。</summary>
    public static string? CheckDocuments(string? documents)
    {
        if (string.IsNullOrWhiteSpace(documents))
        {
            return null;
        }

        var list = documents.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (list.Length > MaxDocuments)
        {
            return $"附件最多 {MaxDocuments} 个";
        }

        foreach (var url in list)
        {
            if (!System.Text.RegularExpressions.Regex.IsMatch(
                    url, DocumentShapePattern, System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            {
                return "附件地址无效,请通过上传接口获取";
            }
        }

        return null;
    }
}
