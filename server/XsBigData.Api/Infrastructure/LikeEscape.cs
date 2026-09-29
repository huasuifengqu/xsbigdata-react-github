namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 安全审查 S7(2026-09-12):LIKE 关键字转义统一口径——此前仅隔离表查询手工转义
/// (QuarantineEndpoints),其余 Contains 关键字搜索均未转义 %/_:恶意或误输入的通配符
/// 会让前缀匹配退化为全表匹配(B-tree 索引失效),大表上即放大为慢查询。
/// 转义 \ → \\、% → \%、_ → \_,配合 EF 翻译出的 LIKE ... ESCAPE '\' 使用;
/// 调用方拼 %...% 包裹前先经本方法处理。
/// </summary>
public static class LikeEscape
{
    /// <summary>转义 LIKE 通配符(\、%、_),返回可直接嵌入 pattern 的字面量。</summary>
    public static string Escape(string keyword) =>
        keyword.Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_");

    /// <summary>空串/空白返回 null,否则转义并包裹为 %keyword% 模糊匹配形态。</summary>
    public static string? ContainsPattern(string? keyword) =>
        string.IsNullOrWhiteSpace(keyword) ? null : $"%{Escape(keyword.Trim())}%";
}
