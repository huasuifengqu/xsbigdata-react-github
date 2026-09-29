using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Domain.System;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Statistics;

/// <summary>
/// 产业字典(A-P2-13):由 StatisticsEndpoints 顶部硬编码数组迁到 system_settings,
/// 新增产业改配置即可,不用重新发布。存储键 <see cref="SettingKey"/>,值为 JSON 字符串数组
/// (下标即产业数字码,index 0 为空串占位,与老系统 propertyclass 口径一致)。
/// 读写走进程内缓存(短 TTL),避免大屏每请求查库。
/// 审查 2026-09-08 A-12:默认值由 DbSeeder 启动种子幂等落库(读路径零写入)。
/// 审查 N-8(2026-09-09):TTL 缓存交 IMemoryCache——原手写 lock + 静态字段 + TimeSpan 判过期
/// 是对已注册 IMemoryCache(Program.cs AddMemoryCache)的重复造轮子。
/// </summary>
public static class IndustryDictionary
{
    /// <summary>system_settings 键:产业字典(JSON 数组)。</summary>
    public const string SettingKey = "statistics.industry_names";

    /// <summary>IMemoryCache 键。</summary>
    private const string CacheKey = "statistics:industry-names";

    /// <summary>缓存有效期:大屏读多写极少,5 分钟内允许读到稍旧字典。</summary>
    private static readonly TimeSpan CacheTtl = TimeSpan.FromMinutes(5);

    /// <summary>老系统产业字典默认值(顺序同老版大屏下拉 1 粮油 ~ 7 中药,index 0 空串占位)。</summary>
    internal static readonly string[] DefaultNames = ["", "粮油", "蔬菜", "茶果", "花卉", "水产", "种业", "中药"];

    /// <summary>读取产业字典:缓存未过期直接返回;否则查库,库中未配置时回退默认值(落库由 DbSeeder 负责,读路径零写入)。
    /// 审查 XS-PERF-04:回源走 CacheEntryLoader——按 key 单飞防冷缓存穿透,工厂自建 scope 且不捕获请求 ct。</summary>
    public static Task<string[]> GetNamesAsync(IMemoryCache cache, IServiceScopeFactory scopeFactory)
    {
        return Infrastructure.CacheEntryLoader.GetOrCreateAsync(
            cache, CacheKey, CacheTtl,
            async (scopes, ct) =>
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
                var stored = (await db.SystemSettings.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.Key == SettingKey, ct))?.Value;
                return Parse(stored);
            },
            scopeFactory);
    }

    /// <summary>
    /// 解析存量配置值:JSON 数组优先,兼容逗号分隔;空/解析失败回退默认字典。
    /// 约束:至少保留 index 0 占位,保证"数字码 = 数组下标"的口径不破。
    /// </summary>
    internal static string[] Parse(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored))
        {
            return DefaultNames;
        }

        string[]? parsed = null;
        var trimmed = stored.Trim();
        if (trimmed.StartsWith('['))
        {
            try
            {
                parsed = JsonSerializer.Deserialize<string[]>(trimmed);
            }
            catch (JsonException)
            {
                parsed = null;
            }
        }
        else
        {
            parsed = trimmed.Split([',', '，'], StringSplitOptions.RemoveEmptyEntries);
        }

        if (parsed is null || parsed.Length == 0)
        {
            return DefaultNames;
        }

        // index 0 必须是空串占位:配置缺省时补齐,保持数字码 ↔ 下标映射稳定
        return parsed[0] == "" ? parsed : [string.Empty, .. parsed];
    }

    /// <summary>序列化为 JSON 数组落库(逗号分隔的中文名易与分隔符冲突,统一 JSON)。</summary>
    internal static string Format(IReadOnlyList<string> names) =>
        JsonSerializer.Serialize(names);

    /// <summary>数字码/中文名 → 中文名(纯数字且在字典范围内按下标翻译,否则原样返回)。</summary>
    internal static string ToName(string[] names, string? industry) =>
        int.TryParse(industry, out var code) && code >= 1 && code < names.Length ? names[code] : industry ?? "";

    /// <summary>中文名反查数字码(按数字存储的表允许中文过滤参数);未命中返回原文。</summary>
    internal static string? ToCode(string[] names, string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return null;
        }

        var index = Array.FindIndex(names, n => n == name.Trim());
        return index > 0 ? index.ToString() : name.Trim();
    }
}
