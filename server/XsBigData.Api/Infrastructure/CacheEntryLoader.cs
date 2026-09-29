using System.Collections.Concurrent;
using Microsoft.Extensions.Caching.Memory;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 内存缓存装载助手(审查 XS-PERF-04,2026-09-11):收敛 IMemoryCache 回源的三个坑——
/// ① 无 per-key 锁,冷缓存并发请求各自执行一遍回源(穿透放大);此处按 key 单飞串行,
/// 等待者拿到锁后先查缓存,命中的直接复用先到者结果;
/// ② 回源闭包捕获请求作用域对象(Scoped DbContext)与请求 ct,请求断开后闭包仍在执行,
/// ObjectDisposedException/OperationCanceledException 噪声;此处强制工厂自建 scope,
/// 并以 <see cref="CancellationToken.None"/> 执行回源(回源属后台语义,不随单个请求生死);
/// ③ 回源异常会向并发等待者传播,见调用方注释。
/// 仅适用于少数固定 key(门内字典无淘汰);高频动态 key 场景需另配淘汰策略,勿直接复用。
/// </summary>
public static class CacheEntryLoader
{
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> Gates = new(StringComparer.Ordinal);

    /// <summary>
    /// 安全审查 P5(2026-09-12):门字典有界防线——原实现只增不减,动态 key 场景下无界增长。
    /// 超过上限时移除空闲(未被持有)的门,数量回到一半即停。竞态下被移除的门可能仍被
    /// 并发等待者短暂持有(故不 Dispose),最坏代价只是该 key 瞬时失去单飞,功能无损;
    /// 本助手的设计前提仍是"少数固定 key"(见类型注释),此处仅作失控兜底。
    /// </summary>
    internal const int MaxGates = 256;

    private static void EvictIdleGatesIfNeeded()
    {
        if (Gates.Count <= MaxGates)
        {
            return;
        }

        foreach (var key in Gates.Keys)
        {
            if (Gates.Count <= MaxGates / 2)
            {
                break;
            }

            // CurrentCount == 1 = 无持有者;TryRemove 失败说明恰好被并发取走,跳过即可
            if (Gates.TryGetValue(key, out var gate) && gate.CurrentCount == 1)
            {
                Gates.TryRemove(key, out _);
            }
        }
    }

    public static async Task<T> GetOrCreateAsync<T>(
        IMemoryCache cache, string key, TimeSpan ttl, Func<IServiceScopeFactory, CancellationToken, Task<T>> factory,
        IServiceScopeFactory scopeFactory)
    {
        if (cache.TryGetValue(key, out T? cached) && cached is not null)
        {
            return cached;
        }

        EvictIdleGatesIfNeeded();
        var gate = Gates.GetOrAdd(key, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync().ConfigureAwait(false);
        try
        {
            // 双检:拿到锁后先到者可能已回源完毕
            if (cache.TryGetValue(key, out cached) && cached is not null)
            {
                return cached;
            }

            // 回源与请求作用域/令牌解耦(见类型注释 ②);db 等依赖由工厂在自建 scope 内解析
            var value = await factory(scopeFactory, CancellationToken.None).ConfigureAwait(false);
            cache.Set(key, value, ttl);
            return value;
        }
        finally
        {
            gate.Release();
        }
    }
}
