using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Infrastructure;

/// <summary>上传发布与异常清理共用同一预留行锁，避免清理已确认的文件。</summary>
internal static class PortalUploadReservation
{
    /// <summary>在调用方事务内锁定仍处于预留态的记录。</summary>
    internal static async Task<PortalDocFile?> LockAsync(XsBigDataDbContext db, long id, CancellationToken ct)
    {
        var rows = await db.PortalDocFiles.FromSqlInterpolated($"""
            SELECT * FROM portal_doc_files
            WHERE id = {id} AND state = {(int)PortalDocFileState.Reserved}
            FOR UPDATE
            """).AsNoTracking().ToListAsync(ct);
        return rows.SingleOrDefault();
    }

    internal static async Task<bool> DiscardAsync(XsBigDataDbContext db, long id, string root, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var row = await LockAsync(db, id, ct);
        if (row is null)
        {
            return false;
        }

        var prefix = PortalFilesPath.UrlPrefix + "/";
        if (!row.Url.StartsWith(prefix, StringComparison.Ordinal))
        {
            throw new IOException($"上传预留 {id} 的文件路径无效");
        }

        // 持锁到文件和预留行都清理完成。磁盘操作失败时保留预留行，下一轮可以继续清理。
        DeleteIfPresent(ResolveUnderRoot(root, row.Url[prefix.Length..]));
        if (row.TempPath is { } tempPath)
        {
            DeleteIfPresent(ResolveUnderRoot(PortalFilesPath.ResolveStagingRoot(root), tempPath));
        }

        await db.PortalDocFiles.Where(f => f.Id == id).ExecuteDeleteAsync(ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    private static string ResolveUnderRoot(string root, string relative)
    {
        var path = Path.GetFullPath(Path.Combine(root, relative));
        var underRoot = Path.GetRelativePath(root, path);
        if (underRoot is "." or ".." || Path.IsPathRooted(underRoot)
            || underRoot.StartsWith($"..{Path.DirectorySeparatorChar}", StringComparison.Ordinal))
        {
            throw new IOException("上传预留的文件路径超出存储根目录");
        }

        return path;
    }

    internal static void DeleteIfPresent(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (DirectoryNotFoundException)
        {
            // 写入前失败、尚未创建目录时也可回收预留。
        }
    }
}
