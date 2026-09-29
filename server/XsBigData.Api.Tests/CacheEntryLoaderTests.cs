using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Infrastructure;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 内存缓存装载助手(XS-PERF-04/P5):按 key 单飞、双检复用、回源异常不落缓存。
/// 门字典为进程级静态,用例以唯一 key 隔离。
/// </summary>
public class CacheEntryLoaderTests
{
    private static readonly IMemoryCache Cache = new MemoryCache(new MemoryCacheOptions());

    /// <summary>手工推进/阻塞回源的控制点:等待者锁在门上,由测试放开。</summary>
    private sealed class Counter
    {
        public int Field;
        public int Value;
    }

    private sealed class Gate
    {
        private readonly TaskCompletionSource _entered = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task EnterTask => _entered.Task;

        public void Enter() => _entered.TrySetResult();

        public void Release() => _release.TrySetResult();

        public Func<IServiceScopeFactory, CancellationToken, Task<T>> Factory<T>(T value, Counter counter)
        {
            return (_, _) =>
            {
                counter.Value = Interlocked.Increment(ref counter.Field);
                _entered.TrySetResult();
                return _release.Task.ContinueWith(_ => value);
            };
        }
    }

    [Fact]
    public async Task 命中缓存直接返回不回源()
    {
        Cache.Set("ce:hit", "cached", TimeSpan.FromMinutes(1));
        var invoked = false;

        var value = await CacheEntryLoader.GetOrCreateAsync(
            Cache, "ce:hit", TimeSpan.FromMinutes(1),
            (_, _) => { invoked = true; return Task.FromResult("fresh"); },
            new ServiceCollection().BuildServiceProvider().GetRequiredService<IServiceScopeFactory>());

        Assert.Equal("cached", value);
        Assert.False(invoked);
    }

    [Fact]
    public async Task 冷缓存回源一次并写入()
    {
        Cache.Remove("ce:cold");
        var provider = new ServiceCollection().BuildServiceProvider().GetRequiredService<IServiceScopeFactory>();
        var invoked = 0;

        var first = await CacheEntryLoader.GetOrCreateAsync<string>(
            Cache, "ce:cold", TimeSpan.FromMinutes(1), (_, _) => { invoked++; return Task.FromResult("v1"); }, provider);
        var second = await CacheEntryLoader.GetOrCreateAsync<string>(
            Cache, "ce:cold", TimeSpan.FromMinutes(1), (_, _) => { invoked++; return Task.FromResult("v2"); }, provider);

        Assert.Equal("v1", first);
        Assert.Equal("v1", second);
        Assert.Equal(1, invoked);
    }

    [Fact]
    public async Task 并发回源按key单飞只执行一次工厂()
    {
        Cache.Remove("ce:flight");
        var provider = new ServiceCollection().BuildServiceProvider().GetRequiredService<IServiceScopeFactory>();
        var gate = new Gate();
        var counter = new Counter();
        var factory = gate.Factory("shared", counter);

        var tasks = Enumerable.Range(0, 8)
            .Select(_ => CacheEntryLoader.GetOrCreateAsync<string>(Cache, "ce:flight", TimeSpan.FromMinutes(1), factory, provider))
            .ToArray();

        // 首个进入工厂后,其余应全部被门挡住而非各自回源
        await gate.EnterTask.WaitAsync(TimeSpan.FromSeconds(5));
        await Task.Delay(100);
        Assert.Equal(1, counter.Value);

        gate.Release();
        var results = await Task.WhenAll(tasks);
        Assert.All(results, r => Assert.Equal("shared", r));
        Assert.Equal(1, counter.Value);
    }

    [Fact]
    public async Task 回源异常向等待者传播且不落缓存()
    {
        Cache.Remove("ce:fail");
        var provider = new ServiceCollection().BuildServiceProvider().GetRequiredService<IServiceScopeFactory>();

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            CacheEntryLoader.GetOrCreateAsync<string>(
                Cache, "ce:fail", TimeSpan.FromMinutes(1),
                (_, _) => throw new InvalidOperationException("上游失败"), provider));

        // 失败未落缓存:下一轮回源重新执行
        var recovered = await CacheEntryLoader.GetOrCreateAsync<string>(
            Cache, "ce:fail", TimeSpan.FromMinutes(1), (_, _) => Task.FromResult("ok"), provider);
        Assert.Equal("ok", recovered);
    }

    [Fact]
    public async Task 回源令牌不随调用方取消()
    {
        Cache.Remove("ce:cancel");
        CancellationToken captured = CancellationToken.None;
        using var cts = new CancellationTokenSource();
        var provider = new ServiceCollection().BuildServiceProvider().GetRequiredService<IServiceScopeFactory>();

        var value = await CacheEntryLoader.GetOrCreateAsync<string>(
            Cache, "ce:cancel", TimeSpan.FromMinutes(1),
            (_, ct) => { captured = ct; return Task.FromResult("done"); }, provider);

        Assert.Equal("done", value);
        Assert.False(captured.CanBeCanceled);
        Assert.False(cts.IsCancellationRequested || captured.IsCancellationRequested);
    }
}
