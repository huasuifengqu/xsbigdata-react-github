using Xunit;
using XsBigData.Api.Features.Statistics;

namespace XsBigData.Api.Tests;

/// <summary>产业字典(A-P2-13)纯函数:存量值解析/序列化与产业名 ↔ 数字码往返。</summary>
public class IndustryDictionaryTests
{
    [Fact]
    public void 空配置回退到默认产业字典()
    {
        // Arrange/Act
        var names = IndustryDictionary.Parse(null);

        // Assert:index 0 空串占位,1 粮油 ~ 7 中药
        Assert.Equal(IndustryDictionary.DefaultNames, names);
        Assert.Equal("", names[0]);
        Assert.Equal("粮油", names[1]);
        Assert.Equal("中药", names[^1]);
    }

    [Fact]
    public void 空白与损坏JSON回退到默认字典()
    {
        // Arrange/Act/Assert:非法 JSON 不抛异常,静默回退
        Assert.Equal(IndustryDictionary.DefaultNames, IndustryDictionary.Parse("  "));
        Assert.Equal(IndustryDictionary.DefaultNames, IndustryDictionary.Parse("[不是JSON"));
        Assert.Equal(IndustryDictionary.DefaultNames, IndustryDictionary.Parse("[]"));
    }

    [Fact]
    public void JSON数组配置按原样解析()
    {
        // Arrange:管理员在 system_settings 里新增了"渔业",index 0 保持空串占位
        const string stored = """["", "粮油", "蔬菜", "渔业"]""";

        // Act
        var names = IndustryDictionary.Parse(stored);

        // Assert
        Assert.Equal(["", "粮油", "蔬菜", "渔业"], names);
    }

    [Fact]
    public void 逗号分隔存量值兼容解析且补回占位()
    {
        // Arrange:老式逗号配置忘了写 index 0 占位
        const string stored = "粮油,蔬菜,茶果";

        // Act
        var names = IndustryDictionary.Parse(stored);

        // Assert:自动补 index 0 空串,数字码 ↔ 下标口径不破
        Assert.Equal(["", "粮油", "蔬菜", "茶果"], names);
    }

    [Fact]
    public void 中文逗号分隔同样兼容()
    {
        // Arrange/Act
        var names = IndustryDictionary.Parse("粮油,蔬菜,茶果");

        // Assert
        Assert.Equal(4, names.Length);
        Assert.Equal("茶果", names[^1]);
    }

    [Fact]
    public void 序列化后往返解析结果一致()
    {
        // Arrange
        string[] names = ["", "粮油", "花卉", "新产业"];

        // Act:Format 落库 → Parse 读回
        var roundTrip = IndustryDictionary.Parse(IndustryDictionary.Format(names));

        // Assert
        Assert.Equal(names, roundTrip);
    }

    [Fact]
    public void 数字码翻译为中文名且范围外原样返回()
    {
        // Arrange
        string[] names = ["", "粮油", "蔬菜"];

        // Act/Assert:合法码按下标翻译;超界/非数字/原文中文原样返回
        Assert.Equal("粮油", IndustryDictionary.ToName(names, "1"));
        Assert.Equal("蔬菜", IndustryDictionary.ToName(names, "2"));
        Assert.Equal("9", IndustryDictionary.ToName(names, "9"));
        Assert.Equal("水产", IndustryDictionary.ToName(names, "水产"));
        Assert.Equal("", IndustryDictionary.ToName(names, null));
    }

    [Fact]
    public void 中文名反查数字码且未命中返回原文()
    {
        // Arrange
        string[] names = ["", "粮油", "蔬菜"];

        // Act/Assert:命中返回码;未命中/空值各自兜底
        Assert.Equal("2", IndustryDictionary.ToCode(names, "蔬菜"));
        Assert.Equal("2", IndustryDictionary.ToCode(names, " 蔬菜 "));
        Assert.Equal("花卉", IndustryDictionary.ToCode(names, "花卉"));
        Assert.Null(IndustryDictionary.ToCode(names, "  "));
    }

    [Fact]
    public void 产业名与数字码完整往返()
    {
        // Arrange:配置字典
        string[] names = ["", "粮油", "蔬菜", "茶果", "花卉", "水产", "种业", "中药"];

        // Act:中文 → 码 → 中文,逐一往返
        var roundTrips = names.Skip(1)
            .Select(n => IndustryDictionary.ToName(names, IndustryDictionary.ToCode(names, n)))
            .ToList();

        // Assert
        Assert.Equal(names.Skip(1), roundTrips);
    }
}
