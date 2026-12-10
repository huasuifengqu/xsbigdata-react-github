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
/// 2026-12-10(P2-2):原实现"先查已用 → 落盘 → 插库"三步之间没有原子性,并发上传可基于
/// 同一份旧用量双双通过配额检查;文件复制又在数据库异常清理逻辑之外,失败可能残留文件。
/// 现改为四段:①原子预留额度(按用户 advisory 锁 + 预留行,预留即占配额)→ ②写暂存区
/// (不在静态伺服根内,对外不可达)→ ③发布到正式路径 → ④确认登记(Reserved→Completed)。
/// 任一步失败都回滚预留行并删除暂存/已发布文件;进程崩溃遗留的预留行由
/// PortalUploadReconcileService 对账回收。
/// </summary>
public static class PortalAttachmentEndpoints
{
    private const long MaxBytes = 5 * 1024 * 1024;

    /// <summary>文档附件上限(申报/验收材料;P4)。</summary>
    private const long MaxDocumentBytes = 10 * 1024 * 1024;

    /// <summary>每用户存储配额(文档+图片合计;A3,2026-09-28)。</summary>
    private const long PerUserQuotaBytes = 100L * 1024 * 1024;

    /// <summary>
    /// 配额预留 advisory lock 的类键(审查修复 2026-12-10 P2-2):与 OwnerUserId 组成
    /// (classid, key) 两段事务级锁,让同一用户的并发上传串行通过"查已用 + 插预留行"。
    /// 键位与阀门控制(7_813_441)、告警评估(7_813_442)、数据库维护(7_813_444)错开,互不冲突。
    /// </summary>
    private const int QuotaLockClass = 7_813_445;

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
        HttpContext http, IWebHostEnvironment env, XsBigDataDbContext db, int ownerUserId,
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
        await using var content = file.OpenReadStream();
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
        var monthSegment = now.ToString("yyyyMM", CultureInfo.InvariantCulture);
        var fileName = $"{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
        var url = subPath.Length == 0
            ? $"{PortalFilesPath.UrlPrefix}/{monthSegment}/{fileName}"
            : $"{PortalFilesPath.UrlPrefix}/{subPath}/{monthSegment}/{fileName}";

        // 暂存区与正式根平级(不在静态伺服根内,上传中途对外不可达);对账任务按 TempPath 回收
        var stagingRoot = PortalFilesPath.ResolveStagingRoot(root);
        var tempRelative = fileName + ".uploading";
        var tempPath = Path.Combine(stagingRoot, tempRelative);

        var reservation = new PortalDocFile
        {
            Url = url,
            OwnerUserId = ownerUserId,
            SizeBytes = file.Length,
            CreateTime = now,
            State = PortalDocFileState.Reserved,
            TempPath = tempRelative,
        };

        // 同一用户串行查用量并提交预留；预留和已完成文件均计入配额。
        await using (var transaction = await db.Database.BeginTransactionAsync(ct))
        {
            await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({QuotaLockClass}, {ownerUserId})", ct);
            var used = await db.PortalDocFiles
                .Where(f => f.OwnerUserId == ownerUserId)
                .SumAsync(f => (long?)f.SizeBytes, ct) ?? 0;
            if (used + file.Length > PerUserQuotaBytes)
            {
                return Results.Json(ApiResponse<AttachmentItem>.Fail(
                        $"存储空间不足:附件总量已达上限({PerUserQuotaBytes / 1024 / 1024}MB),请先清理不需要的附件"),
                    statusCode: StatusCodes.Status400BadRequest);
            }

            db.PortalDocFiles.Add(reservation);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }

        var finalPath = Path.Combine(root, subPath, monthSegment, fileName);
        try
        {
            Directory.CreateDirectory(stagingRoot);
            await using (var stream = new FileStream(tempPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                await content.CopyToAsync(stream, ct);
            }

            // 暂存写完才持行锁。回收先拿到锁时，上传不能再发布；发布先拿到锁时，回收会重新检查状态。
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            if (await PortalUploadReservation.LockAsync(db, reservation.Id, ct) is null)
            {
                PortalUploadReservation.DeleteIfPresent(tempPath);
                return Results.Json(ApiResponse<AttachmentItem>.Fail("上传已失效,请重试"),
                    statusCode: StatusCodes.Status409Conflict);
            }

            Directory.CreateDirectory(Path.GetDirectoryName(finalPath)!);
            File.Move(tempPath, finalPath);
            await db.PortalDocFiles.Where(f => f.Id == reservation.Id)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(f => f.State, PortalDocFileState.Completed)
                    .SetProperty(f => f.TempPath, (string?)null), ct);
            await transaction.CommitAsync(ct);
        }
        catch
        {
            // 请求取消后仍尝试清理。按预留态加锁，提交结果未确认时也不会删除已完成的文件。
            using var cleanup = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            try
            {
                await PortalUploadReservation.DiscardAsync(db, reservation.Id, root, cleanup.Token);
            }
            catch (Exception ex)
            {
                var logger = http.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger(nameof(PortalAttachmentEndpoints));
                logger.LogWarning(ex, "上传预留 {ReservationId} 清理失败，交由后台对账", reservation.Id);
            }

            throw;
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
