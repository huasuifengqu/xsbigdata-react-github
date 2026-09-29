using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using Xunit;
using XsBigData.Api.Features.EtlGovernance;

namespace XsBigData.Api.Tests;

/// <summary>
/// LegacyMirrorSql.Compose 参数编号契约(审查 M-6):头段/WHERE 片段/尾段合并时占位符
/// 按实参顺序重排——编号错位会让 WHERE 过滤条件静默漂移(把 tail 的 LIMIT 当成 where 的
/// 时间参数之类),此前仅靠注释约定防护,现以单元测试钉死。
/// </summary>
public class LegacyMirrorSqlComposeTests
{
    [Fact]
    public void Compose按实参顺序重排占位符编号()
    {
        var head = FormattableStringFactory.Create("UPDATE t SET u = {0} WHERE", "alice");
        var where = new LegacyMirrorSql.SqlFragment(
            "x >= {0}::timestamp AND x < {1}::timestamp AND ({2}::text IS NULL OR r = {2})",
            ["2026-01-01 00:00:00", "2026-02-01 00:00:00", "bad-value"]);
        var tail = FormattableStringFactory.Create("LIMIT {0}", 25);

        var composed = LegacyMirrorSql.Compose(head, where, tail);

        Assert.Equal(
            "UPDATE t SET u = {0} WHERE x >= {1}::timestamp AND x < {2}::timestamp" +
            " AND ({3}::text IS NULL OR r = {3}) LIMIT {4}",
            composed.Format);
        var args = composed.GetArguments();
        Assert.Equal(5, args.Length);
        Assert.Equal("alice", args[0]);
        Assert.Equal(25, args[4]);
    }

    [Fact]
    public void 隔离处置工厂方法占位符连续且可直接格式化()
    {
        var where = new LegacyMirrorSql.SqlFragment(
            "q.batch_at >= {0}::timestamp AND q.batch_at < {1}::timestamp" +
            " AND ({2}::text IS NULL OR q.reason = {2}) AND ({3}::text IS NULL OR q.status = {3})",
            ["2026-01-01 00:00:00", "2026-02-01 00:00:00", "bad-value", "pending"]);
        var user = "alice";

        var candidates = new (string Name, FormattableString Sql)[]
        {
            ("claim", LegacyMirrorSql.QuarantineClaim(where, user)),
            ("ignore", LegacyMirrorSql.QuarantineIgnore(where, "处置备注", user)),
            ("revert", LegacyMirrorSql.QuarantineRevertPending(where, user)),
            ("claimed-keys", LegacyMirrorSql.QuarantineClaimedKeys(where, user, limit: 100)),
            ("replay", FormattableStringFactory.Create(
                LegacyMirrorSql.QuarantineReplay(" AND (q.legacy_table = {1} AND q.legacy_id = {2})"),
                user, "yw_c_sensor_tbl", 42L)),
        };

        foreach (var (name, sql) in candidates)
        {
            var argCount = sql.GetArguments().Length;
            var indices = PlaceholderIndices(sql.Format).ToList();
            Assert.True(indices.Count > 0, $"{name}: 未生成任何占位符");
            // 同一参数可在格式串中复用(如 ({2}::text IS NULL OR q.reason = {2})),契约是:
            // 每个实参至少被一个占位符引用、编号无空洞、不越界(越界即 string.Format 抛 FormatException)
            var distinct = indices.Distinct().OrderBy(x => x).ToList();
            Assert.True(distinct.SequenceEqual(Enumerable.Range(0, argCount)),
                $"{name}: 占位符编号有空洞或越界,实际 [{string.Join(',', indices)}],实参 {argCount} 个");
            // 占位符编号不越界(直接格式化即验证)
            var rendered = string.Format(CultureInfo.InvariantCulture, sql.Format, sql.GetArguments());
            Assert.DoesNotContain("{", rendered);
        }
    }

    [Fact]
    public void 重放SQL包含唯一约束冲突兜底()
    {
        // 审查 M-1:重放 INSERT 必须带 ON CONFLICT DO NOTHING,依赖 (sensor_id, recorded_at) 唯一索引,
        // 并发重放穿透 NOT EXISTS 时后提交者跳过重复行而非整批失败
        var sql = LegacyMirrorSql.QuarantineReplay("q.status = 'claimed' AND q.claimed_by = {0}");
        Assert.Contains("ON CONFLICT (sensor_id, recorded_at) DO NOTHING", sql, StringComparison.Ordinal);
        Assert.Contains("DISTINCT ON (sensor_id, recorded_at)", sql, StringComparison.Ordinal);
    }

    private static IEnumerable<int> PlaceholderIndices(string format) =>
        Regex.Matches(format, @"\{(\d+)\}").Select(m => int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture));
}
