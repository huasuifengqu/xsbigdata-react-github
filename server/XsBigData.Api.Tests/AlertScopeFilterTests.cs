using Microsoft.EntityFrameworkCore;
using XsBigData.Api.Domain.Alert;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;
using XsBigData.Api.Features.Alerts;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 告警归属链过滤谓词构造(清单/标读/未读数/月统计共用的口径单点):
/// 三种数据范围的分派与"无归属链目标保持全域"的既定口径。含设备子查询的分支
/// 依赖库数据,其真值由批次 C 集成测试覆盖;此处断言分派逻辑与短路分支。
/// </summary>
public class AlertScopeFilterTests
{
    private static XsBigDataDbContext NewContext() => new(
        new DbContextOptionsBuilder<XsBigDataDbContext>().UseNpgsql("Host=unused").Options);

    private static DataScope Scope(bool scopeAll = false, int? currentBaseId = null, IReadOnlySet<int>? allowed = null) =>
        new(1, scopeAll, allowed ?? new HashSet<int> { 1 }.ToHashSet(), currentBaseId);

    private static AlertEvent Event(AlertTargetType type) => new()
    {
        TargetName = "目标",
        TargetType = type,
        TargetId = 0,
        AlertType = AlertType.OverUpper,
        OccurredAt = Infrastructure.BeijingClock.Now,
    };

    [Fact]
    public void 全域且未选基地返回null不过滤()
    {
        Assert.Null(AlertScopeFilter.Build(NewContext(), Scope(scopeAll: true)));
    }

    [Fact]
    public void 选中基地返回谓词()
    {
        var predicate = AlertScopeFilter.Build(NewContext(), Scope(scopeAll: true, currentBaseId: 3));
        Assert.NotNull(predicate);
    }

    [Fact]
    public void 有限基地集合返回谓词()
    {
        var predicate = AlertScopeFilter.Build(NewContext(), Scope(allowed: new HashSet<int> { 2, 3 }.ToHashSet()));
        Assert.NotNull(predicate);
    }

    [Fact]
    public void 同步管道告警不受范围过滤()
    {
        // ETL 管道告警 TargetId 恒 0,属"无归属链目标保持全域"口径;|| 短路不触库
        var predicate = AlertScopeFilter.Build(NewContext(), Scope(currentBaseId: 3))!.Compile();
        Assert.True(predicate(Event(AlertTargetType.Sync)));
    }

    [Fact]
    public void 第三方农机告警不受范围过滤()
    {
        var predicate = AlertScopeFilter.Build(
            NewContext(), Scope(allowed: new HashSet<int> { 2 }.ToHashSet()))!.Compile();
        Assert.True(predicate(Event(AlertTargetType.AgriMachine)));
    }
}
