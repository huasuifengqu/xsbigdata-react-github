namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 门户上传文件物理存储根目录解析(H-2,2026-10-07):上传材料此前落 wwwroot/portal-files,
/// 而发布脚本把整个 wwwroot 搬移为 .bak 并在校验后删除备份,每次发布即物理销毁用户上传材料。
/// 现迁出 wwwroot,默认落 ContentRootPath/portal-files(与 wwwroot 平级,不进构建/发布产物,
/// 发布脚本不再触碰);站点内 URL 形态(/portal-files/**)与静态中间件 RequestPath 不变,
/// 仅物理位置变化。消费点(Program.cs 静态中间件、PortalAttachmentEndpoints 落盘、测试清理)
/// 统一走本类解析,禁止各自 Path.Combine 拼根。
/// </summary>
public static class PortalFilesPath
{
    /// <summary>可选配置键:显式指定门户上传文件的物理存储根目录(缺省 ContentRootPath/portal-files)。</summary>
    public const string ConfigKey = "XsBigData:PortalFilesRoot";

    /// <summary>站点内 URL 前缀(与静态中间件 RequestPath 一致;物理根由 <see cref="ResolveRoot"/> 决定)。</summary>
    public const string UrlPrefix = "/portal-files";

    /// <summary>解析物理根目录:配置键优先(相对路径按当前工作目录展开为绝对路径),未配置取 ContentRootPath/portal-files。</summary>
    public static string ResolveRoot(string? configuredRoot, string contentRootPath) =>
        string.IsNullOrWhiteSpace(configuredRoot)
            ? Path.Combine(contentRootPath, "portal-files")
            : Path.GetFullPath(configuredRoot);

    /// <summary>
    /// 上传暂存区(审查修复 2026-12-10 P2-2):与正式根平级的独立目录,**不在静态伺服根内**,
    /// 上传中途的文件经 URL 不可达。正式根被静态中间件按 /portal-files 伺服,暂存区没有对应
    /// RequestPath,故未确认登记的文件不会被匿名取到。
    /// </summary>
    public static string ResolveStagingRoot(string portalFilesRoot)
    {
        var root = Path.TrimEndingDirectorySeparator(portalFilesRoot);
        var parent = Path.GetDirectoryName(root)
            ?? throw new InvalidOperationException("门户文件存储根目录必须能创建平级暂存目录");
        return Path.Combine(parent, Path.GetFileName(root) + "-staging");
    }

    /// <summary>
    /// 启动迁移判定(纯函数可单测):仅当旧布局目录存在且有内容、且新根不存在或为空时才整体搬移;
    /// 新根已有内容(用户已在新目录上传过/上次已迁)一律不判定迁移,避免搬移吞掉新数据。
    /// </summary>
    public static bool ShouldMigrateLegacyRoot(string legacyRoot, string newRoot) =>
        Directory.Exists(legacyRoot)
        && Directory.EnumerateFileSystemEntries(legacyRoot).Any()
        && (!Directory.Exists(newRoot) || !Directory.EnumerateFileSystemEntries(newRoot).Any());
}
