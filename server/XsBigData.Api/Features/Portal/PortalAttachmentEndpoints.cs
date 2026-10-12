using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 门户附件上传(P3,方案 §五-③ 供需图片):门户账号登录后可用,替代老门户
/// "yfGeographyinfoTbl/edit 当附件接口"的语义错位 hack(方案 §1.2)。
/// 白名单扩展名 + Content-Type 双校验 + magic number 签名校验(安全审查 M-7,2026-09-10)
/// + 5MB/10MB 上限,落门户上传根/{yyyyMM}(H-2 起物理根迁出 wwwroot,经 PortalFilesPath 解析),
/// 静态文件中间件按同一根伺服;
/// 文档附件目录(/portal-files/docs)不再匿名伺服:由 PortalDocsAccessGate 鉴权 +
/// FIX-06 逐文件归属校验后,经静态中间件强制 attachment 下载头(M-14)。
/// 图片访问模型为"GUID 能力 URL 无鉴权伺服"(设计取舍:枚举不现实、扩展名白名单排除 html/svg)。
/// 2026-09-28(A3):图片与文档统一登记 PortalDocFiles(归属 + 字节数),上传前按
/// OwnerUserId 累计校验每用户存储配额——上传是唯一没有总量闸的写路径,单账号可低速灌盘。
/// </summary>
public static class PortalAttachmentEndpoints
{
    private const long MaxBytes = 5 * 1024 * 1024;

    /// <summary>文档附件上限(申报/验收材料;P4)。</summary>
    private const long MaxDocumentBytes = 10 * 1024 * 1024;

    /// <summary>每用户存储配额(文档+图片合计;A3,2026-09-28)。</summary>
    private const long PerUserQuotaBytes = 100L * 1024 * 1024;

    /// <summary>扩展名 → 允许的 Content-Type(两者都对上才收)。</summary>
    private static readonly Dictionary<string, string> AllowedTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".png"] = "image/png",
        [".webp"] = "image/webp",
    };

    /// <summary>文档白名单(申报/验收附件)。</summary>
    private static readonly Dictionary<string, string> AllowedDocumentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = "application/pdf",
        [".doc"] = "application/msword",
        [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };

    public sealed record AttachmentItem(string Url);

    public static IEndpointRouteBuilder MapPortalAttachmentEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/portal/attachments", UploadAsync)
            .RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = PortalAuth.SchemeName })
            .RequireRateLimiting(PortalRateLimiter.WritePolicyName)
            .ProducesEnvelope<AttachmentItem>();
        // 申报/验收文档附件(P4):pdf/doc/docx ≤10MB
        app.MapPost("/api/portal/attachments/documents", UploadDocumentAsync)
            .RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = PortalAuth.SchemeName })
            .RequireRateLimiting(PortalRateLimiter.WritePolicyName)
            .ProducesEnvelope<AttachmentItem>();
        return app;
    }

    private static async Task<IResult> UploadDocumentAsync(
        HttpContext http, IWebHostEnvironment env, XsBigDataDbContext db, CancellationToken ct)
    {
        // FIX-06:文档附件上传时登记归属(上传者 = 当前门户账号),门禁据此逐文件校验。
        // 认证方案已由端点元数据保证,此处防御性兜底:拿不到身份不落盘
        if (!int.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var ownerUserId)
            || ownerUserId <= 0)
        {
            return Results.Json(ApiResponse<AttachmentItem>.Fail("未授权访问"),
                statusCode: StatusCodes.Status401Unauthorized);
        }

        // 子路径 "docs" 同时是 /portal-files 后的 URL 段与门户上传根下的物理子目录,二者保持一致
        return await SaveAsync(http, env, db, ownerUserId, AllowedDocumentTypes, MaxDocumentBytes, "docs", ct);
    }

    private static async Task<IResult> UploadAsync(
        HttpContext http, IWebHostEnvironment env, XsBigDataDbContext db, CancellationToken ct)
    {
        // A3(2026-09-28):图片与文档同一套归属登记 + 配额——图片此前不落表,
        // 是唯一没有总量闸的写路径(单账号 5MB×限流速率可持续灌盘)
        if (!int.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var ownerUserId)
            || ownerUserId <= 0)
        {
            return Results.Json(ApiResponse<AttachmentItem>.Fail("未授权访问"),
                statusCode: StatusCodes.Status401Unauthorized);
        }

        // 图片位直接落门户上传根(yyyyMM 目录在根下),子路径为空串
        return await SaveAsync(http, env, db, ownerUserId, AllowedTypes, MaxBytes, string.Empty, ct);
    }

    private static async Task<IResult> SaveAsync(
        HttpContext http, IWebHostEnvironment env, XsBigDataDbContext? db, int? ownerUserId,
        Dictionary<string, string> allowedTypes, long maxBytes, string subPath, CancellationToken ct)
    {
        var file = http.Request.Form.Files["file"];
        if (file is null || file.Length == 0)
        {
            return Results.Json(ApiResponse<AttachmentItem>.Fail("请选择文件"), statusCode: StatusCodes.Status400BadRequest);
        }

        if (file.Length > maxBytes)
        {
            return Results.Json(ApiResponse<AttachmentItem>.Fail($"文件不能超过 {maxBytes / 1024 / 1024}MB"),
                statusCode: StatusCodes.Status400BadRequest);
        }

        // A3:每用户配额(存量历史行 SizeBytes=0 不计入)。签名校验等廉价闸之后、落盘之前执行
        if (db is not null && ownerUserId is not null)
        {
            var used = await db.PortalDocFiles
                .Where(f => f.OwnerUserId == ownerUserId.Value)
                .SumAsync(f => (long?)f.SizeBytes, ct) ?? 0;
            if (used + file.Length > PerUserQuotaBytes)
            {
                // 文案带具体数值(可操作性补齐):上限从常量插值,不再留第二份硬编码漂移
                return Results.Json(ApiResponse<AttachmentItem>.Fail(
                        $"存储空间不足:附件总量已达上限({PerUserQuotaBytes / 1024 / 1024}MB),请先清理不需要的附件"),
                    statusCode: StatusCodes.Status400BadRequest);
            }
        }

        var ext = Path.GetExtension(file.FileName);
        if (!allowedTypes.TryGetValue(ext, out var allowedType) || file.ContentType != allowedType)
        {
            // 文案按端点白名单列全(可操作性补齐):清单即上方 AllowedTypes/AllowedDocumentTypes 单一来源
            var allowedList = string.Join("/", allowedTypes.Keys.OrderBy(k => k, StringComparer.Ordinal)
                .Select(k => k.TrimStart('.')));
            return Results.Json(ApiResponse<AttachmentItem>.Fail($"不支持的文件类型,仅支持 {allowedList} 格式"),
                statusCode: StatusCodes.Status400BadRequest);
        }

        // 安全审查 M-7(2026-09-10):扩展名与客户端 Content-Type 均可伪造,加 magic number 校验——
        // 内容与声明类型不符(伪装/损坏/多态文件)直接拒绝,不再落盘
        var content = file.OpenReadStream();
        if (!HasValidSignature(ext, content))
        {
            return Results.Json(ApiResponse<AttachmentItem>.Fail("文件内容与声明的类型不符"),
                statusCode: StatusCodes.Status400BadRequest);
        }

        content.Position = 0;

        // 审查 L-5:墙钟只取一次——落盘目录与返回 URL 各读一次 BeijingClock.Now 时,
        // 月末边界两次读取跨月会出现"文件落旧月份目录、URL 指向新月份"的立即 404
        var now = Infrastructure.BeijingClock.Now;
        // H-2(2026-10-07):落盘根迁出 wwwroot,统一经 PortalFilesPath 解析(默认 ContentRootPath/portal-files,
        // 发布脚本不再触碰);subPath 与 /portal-files 后的 URL 段一一对应,静态中间件按同一新根伺服
        var root = PortalFilesPath.ResolveRoot(
            http.RequestServices.GetRequiredService<IConfiguration>()[PortalFilesPath.ConfigKey],
            env.ContentRootPath);
        var dir = Path.Combine(root, Path.Combine(subPath.Split('/')),
            now.ToString("yyyyMM", CultureInfo.InvariantCulture));
        Directory.CreateDirectory(dir);
        var fileName = $"{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
        var filePath = Path.Combine(dir, fileName);
        await using (var stream = File.Create(filePath))
        {
            await file.CopyToAsync(stream, ct);
        }

        var url = subPath.Length == 0
            ? $"{PortalFilesPath.UrlPrefix}/{now:yyyyMM}/{fileName}"
            : $"{PortalFilesPath.UrlPrefix}/{subPath}/{now:yyyyMM}/{fileName}";
        if (db is not null && ownerUserId is not null)
        {
            // FIX-06/A3:落盘即登记归属与字节数;插库失败回滚文件(不留"表里无档、门禁全拒"的死文件)
            db.PortalDocFiles.Add(new PortalDocFile
            {
                Url = url,
                OwnerUserId = ownerUserId.Value,
                SizeBytes = file.Length,
                CreateTime = now,
            });
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch
            {
                File.Delete(filePath);
                throw;
            }
        }

        return Results.Ok(ApiResponse<AttachmentItem>.Ok(new AttachmentItem(url)));
    }

    /// <summary>
    /// 文件头签名校验(M-7):按扩展名比对 magic number。读取头部至多 1KB——图片签名在 0 偏移,
    /// %PDF 按惯例容忍前导字节(某些生成器会在文档头输出注释)。扩展名集合由 allowedTypes 键约束。
    /// </summary>
    private static bool HasValidSignature(string ext, Stream content)
    {
        var head = new byte[1024];
        var read = 0;
        while (read < head.Length)
        {
            var n = content.Read(head, read, head.Length - read);
            if (n == 0)
            {
                break;
            }

            read += n;
        }

        if (read == 0)
        {
            return false;
        }

        bool StartsWith(ReadOnlySpan<byte> signature) =>
            read >= signature.Length && head.AsSpan(0, signature.Length).SequenceEqual(signature);

        return ext.ToLowerInvariant() switch
        {
            ".jpg" or ".jpeg" => StartsWith([(byte)0xFF, (byte)0xD8, (byte)0xFF]),                        // JPEG SOI
            ".png" => StartsWith([(byte)0x89, (byte)0x50, (byte)0x4E, (byte)0x47]),                       // \x89PNG
            ".webp" => read >= 12
                && head.AsSpan(0, 4).SequenceEqual("RIFF"u8)
                && head.AsSpan(8, 4).SequenceEqual("WEBP"u8),
            ".pdf" => head.AsSpan(0, read).IndexOf("%PDF-"u8) >= 0,
            ".doc" => StartsWith(                                                                          // OLE 复合文档
                [(byte)0xD0, (byte)0xCF, (byte)0x11, (byte)0xE0, (byte)0xA1, (byte)0xB1, (byte)0x1A, (byte)0xE1]),
            ".docx" => StartsWith("PK\x03\x04"u8),                                                        // ZIP 容器
            _ => false,
        };
    }
}
