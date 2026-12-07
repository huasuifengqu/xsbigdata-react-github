using Microsoft.EntityFrameworkCore;

namespace XsBigData.Api.Infrastructure.Data;

/// <summary>
/// legacy_mirror 表的 API 侧幂等 DDL 兜底(阶段 6.3)。
/// legacy_mirror 各表由 Migrator 启动时建表;API 只为 quarantine_readings 补处置状态列,
/// 供治理页状态流转使用。缺表(Migrator 从未跑过)时静默跳过——治理端点届时回空集,不阻塞启动。
/// 列定义单一真源在 Contracts.EtlSchema(M-1:与 Migrator 建表 DDL 编译同一份,改契约两侧同时生效)。
/// 补列后按期望列清单校验 information_schema 实际列,不一致即抛异常终止启动(D-1),
/// 避免列漂移静默演变成治理端点运行期 SQL 错误。
/// </summary>
public static class LegacyMirrorEnsure
{
    /// <summary>
    /// quarantine_readings 基础列(表本体由 Migrator 建,API 侧仅校验不建):
    /// 列名 → information_schema.data_type(小写)。由 Contracts.EtlSchema 清单投影。
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> QuarantineBaseColumns =
        Contracts.EtlSchema.QuarantineBaseColumns.ToDictionary(c => c.Name, c => c.PgType);

    /// <summary>
    /// API 侧负责的处置状态列:列名 → ADD COLUMN 片段(由契约 StatusColumnDdl 生成,与校验清单同源)。
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> QuarantineStatusColumns =
        Contracts.EtlSchema.QuarantineStatusColumns.ToDictionary(c => c.Name, Contracts.EtlSchema.StatusColumnDdl);

    /// <summary>
    /// 进程内缓存:DDL 幂等探测只做一次(缺表也标记,避免每轮种子重复探测)。
    /// 审查 2026-09-08 A-1:与"表可用"语义拆分——缺表置它但绝不置 _ready。
    /// </summary>
    private static volatile bool _probeDone;

    /// <summary>缺表时的跳过原因:首次探测与进程内缓存命中复用同一文案,保证调用方判定语义一致。</summary>
    private const string MissingTableReason =
        "legacy_mirror.quarantine_readings 不存在(Migrator 尚未运行),已跳过补列";

    internal static async Task ProbeRuntimeAsync(XsBigDataDbContext db, ILogger logger, CancellationToken ct)
    {
        var exists = await db.Database.SqlQuery<bool>($"""
            SELECT to_regclass('legacy_mirror.quarantine_readings') IS NOT NULL AS "Value"
            """).SingleAsync(ct);
        if (exists)
            await VerifyQuarantineSchemaAsync(db, logger, ct, force: true);
        _ready = exists;
    }

    /// <summary>
    /// quarantine_readings 是否已可用(表存在且列已补齐);治理端点据此回退空集。
    /// 缺表(Migrator 未跑过)时保持 false——治理端点走空集兜底而非直查不存在的表。
    /// </summary>
    public static bool IsQuarantineReady => _ready;

    /// <summary>表可用标志:仅补列成功后置 true(审查 A-1)。</summary>
    private static volatile bool _ready;

    /// <summary>返回 null 表示已就绪;否则为跳过原因(仅缺表场景,调用方记 Warning 日志)。</summary>
    public static async Task<string?> EnsureQuarantineStatusColumnsAsync(XsBigDataDbContext db)
    {
        if (_probeDone)
        {
            // 2026-09-11:探测过但表不可用(缺表)时必须继续返回跳过原因——原实现一律 return null,
            // 调用方(DbSeeder)据 null 判定"表已就绪"并继续做列校验,而缺表时 information_schema
            // 返回空集会把全部期望列判成"缺少",直接拒绝启动。同进程内二次启动 Host
            // (WebApplicationFactory 多测试)即可复现;该缺陷此前被"每进程只启动一次"掩盖。
            return _ready ? null : MissingTableReason;
        }

        var tableExists = await db.Database
            .SqlQuery<bool>($"SELECT to_regclass('legacy_mirror.quarantine_readings') IS NOT NULL AS \"Value\"")
            .SingleAsync();
        if (!tableExists)
        {
            // Migrator 未跑过:不建表(建表含 sensors 外键等完整上下文,归 Migrator 管),治理页回空集。
            // A-1:_ready 保持 false,IsQuarantineReady 必须为不可用
            _probeDone = true;
            return MissingTableReason;
        }

        // 状态列 DDL 从 QuarantineStatusColumns 拼出(与校验清单同源)。
        // StatusColumnDdl 生成的是裸 ADD COLUMN 片段,须逐列包 ALTER TABLE 才是完整语句
        // (与 migrator 侧 SensorReadingPipeline 的同款用法一致;缺失前缀会让启动崩溃 42601)
        var alterTable = $"ALTER TABLE {Contracts.EtlSchema.QuarantineTable}";
        var ddl = string.Join(";\n", QuarantineStatusColumns.Values.Select(fragment => $"{alterTable} {fragment}")) + ";\n" + """
            CREATE INDEX IF NOT EXISTS ix_quarantine_status
                ON legacy_mirror.quarantine_readings(status, batch_at)
            """;
        await db.Database.ExecuteSqlRawAsync(ddl);
        _probeDone = true;
        _ready = true;
        return null;
    }

    /// <summary>
    /// D-1 启动校验:按期望列清单(基础列 + 状态列,单一来源)比对 information_schema 实际列。
    /// 不一致时记 Critical 并抛异常终止启动——列漂移意味着治理端点 SQL 必然出错,带着错 schema
    /// 上线只会把问题推迟到运行期。仅在表已存在时调用(缺表由 EnsureQuarantineStatusColumnsAsync 跳过)。
    /// </summary>
    public static async Task VerifyQuarantineSchemaAsync(
        XsBigDataDbContext db, ILogger logger, CancellationToken ct = default, bool force = false)
    {
        if (_verified && !force)
        {
            return;
        }

        var actual = (await db.Database
            .SqlQuery<ColumnRow>($"""
                SELECT column_name, data_type
                FROM information_schema.columns
                WHERE table_schema = 'legacy_mirror' AND table_name = 'quarantine_readings'
                """)
            .ToListAsync(ct))
            .ToDictionary(r => r.ColumnName, r => r.DataType.ToLowerInvariant());

        // 2026-09-11:表不存在时 information_schema 返回空集,会把全部期望列判成"缺少"。
        // 缺表不是列漂移,直接返回;正常路径已由 Ensure 的跳过语义拦截,此处为纵深防御。
        if (actual.Count == 0 && !force)
        {
            return;
        }

        // 期望集合 = Migrator 建的基础列 + API 补的处置状态列(全部来自 Contracts.EtlSchema 单一来源)
        var expected = new Dictionary<string, string>(QuarantineBaseColumns);
        foreach (var (name, type, _) in Contracts.EtlSchema.QuarantineStatusColumns)
        {
            expected[name] = type;
        }

        var diffs = new List<string>();
        foreach (var (name, type) in expected)
        {
            if (!actual.TryGetValue(name, out var actualType))
            {
                diffs.Add($"缺少列 {name}(期望 {type})");
            }
            else if (actualType != type)
            {
                diffs.Add($"列 {name} 类型不符:期望 {type},实际 {actualType}");
            }
        }

        foreach (var name in actual.Keys.Except(expected.Keys))
        {
            diffs.Add($"多出列 {name}({actual[name]}),期望清单未定义——请核对 Migrator 侧 DDL 是否已同步");
        }

        if (diffs.Count > 0)
        {
            var detail = string.Join("; ", diffs);
            logger.LogCritical("legacy_mirror.quarantine_readings 列结构与期望不一致(单一来源 Contracts.EtlSchema,请核对契约与 Migrator 实际建表是否一致):{Detail}", detail);
            throw new InvalidOperationException(
                $"legacy_mirror.quarantine_readings 列结构校验失败(拒绝启动):{detail}");
        }

        _verified = true;
    }

    /// <summary>进程内缓存:校验通过后不再重复查询。</summary>
    private static volatile bool _verified;

    /// <summary>information_schema.columns 投影行(列名/数据类型)。</summary>
    private sealed record ColumnRow(string ColumnName, string DataType);
}
