using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using XsBigData.Api.Domain.Census;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 契约真伪反证(2026-11 评审):此前门禁只核"文档→产物"一层,文档又由声明的泛型参数派生,
/// 与运行时序列化对象解耦——ValueTuple 被 STJ 序列化成空对象也能一路放行。这里拉取
/// /openapi/v1.json 的真实声明,再与端点的真实响应字段逐一对比,钉住
/// "真实响应 = 声明的 ProducesEnvelope&lt;T&gt;"。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class ContractRuntimeShapeTests(ServerFixture fixture)
{
    [Fact]
    public async Task items端点实际响应字段与OpenAPI声明一致()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        await fixture.SeedScreenGraphAsync(marker, $"契约{marker}");
        var admin = await fixture.AdminAsync();

        var body = await admin.GetEnvelopeAsync("/api/bases/items");
        Assert.True(body.Success, body.Message);
        var actual = FirstObjectKeys(body.Data);

        var doc = await OpenApiDocumentAsync();
        var declared = DeclaredRowKeys(doc, "/api/bases/items", "data");
        Assert.Equal(declared, actual);
    }

    [Fact]
    public async Task 历史曲线点位实际响应字段与OpenAPI声明一致()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var ids = await fixture.SeedScreenGraphAsync(marker, $"契约{marker}");
        var admin = await fixture.AdminAsync();

        var from = Infrastructure.BeijingClock.Now.AddHours(-3).ToString("yyyy-MM-dd HH:mm:ss");
        var to = Infrastructure.BeijingClock.Now.AddMinutes(1).ToString("yyyy-MM-dd HH:mm:ss");
        var body = await admin.GetEnvelopeAsync(
            $"/api/device-screen/readings?sensorId={ids.SensorOnlineId}" +
            $"&from={Uri.EscapeDataString(from)}&to={Uri.EscapeDataString(to)}");
        Assert.True(body.Success, body.Message);

        var points = body.Data.GetProperty("points");
        Assert.True(points.GetArrayLength() > 0, "种子应有窗口内读数");
        var actual = points[0].EnumerateObject().Select(p => p.Name).OrderBy(n => n).ToArray();

        var doc = await OpenApiDocumentAsync();
        var declared = DeclaredRowKeys(doc, "/api/device-screen/readings", "data", "points");
        Assert.Equal(declared, actual);
    }

    [Theory]
    [InlineData("output-rankings", null, true)]
    [InlineData("industry-areas", null, true)]
    [InlineData("annual-trends", null, true)]
    [InlineData("latest-year", "items", true)]
    [InlineData("screen-overview", "outputRankings", true)]
    [InlineData("screen-overview", null, false)]
    public async Task 统计端点实际响应字段与OpenAPI声明一致(string endpoint, string? nested, bool array)
    {
        var ct = TestContext.Current.CancellationToken;
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
        var cache = scope.ServiceProvider.GetRequiredService<IMemoryCache>();
        var marker = ScreenSeedHelpers.NewMarker();
        var ranking = new CensusOutputRanking { Industry = $"排行{marker}", OutputValue = 42 };
        var area = new CensusIndustrialArea { Industry = $"面积{marker}", Area = 19 };
        var annual = new CensusAnnualStat { Industry = "01", Year = 2189, OutputValue = 51, Yield = 12 };
        db.AddRange(ranking, area, annual);
        await db.SaveChangesAsync(ct);
        var cacheKey = endpoint is "industry-areas" or "annual-trends"
            ? $"statistics:{endpoint}:*"
            : $"statistics:{endpoint}";
        cache.Remove(cacheKey);
        try
        {
            var path = $"/api/statistics/{endpoint}";
            var admin = await fixture.AdminAsync();
            var body = await admin.GetEnvelopeAsync(path);
            Assert.True(body.Success, body.Message);
            var value = nested is null ? body.Data : body.Data.GetProperty(nested);
            var chain = nested is null ? new[] { "data" } : new[] { "data", nested };
            var declared = DeclaredKeys(await OpenApiDocumentAsync(), path, array, chain);
            if (array)
            {
                Assert.NotEmpty(value.EnumerateArray());
                Assert.All(value.EnumerateArray(), row => Assert.Equal(declared, ObjectKeys(row)));
            }
            else
            {
                Assert.Equal(declared, ObjectKeys(value));
            }
        }
        finally
        {
            cache.Remove(cacheKey);
            db.RemoveRange(ranking, area, annual);
            await db.SaveChangesAsync(CancellationToken.None);
        }
    }

    private async Task<JsonElement> OpenApiDocumentAsync()
    {
        var res = await fixture.NewSessionClient().GetAsync("/openapi/v1.json");
        res.EnsureSuccessStatusCode();
        return JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement.Clone();
    }

    /// <summary>沿信封属性链(data → points …)走到数组,再取其 items 引用的行 schema 属性名。</summary>
    private static string[] DeclaredRowKeys(JsonElement doc, string path, params string[] envelopeChain) =>
        DeclaredKeys(doc, path, array: true, envelopeChain);

    private static string[] DeclaredKeys(JsonElement doc, string path, bool array, params string[] envelopeChain)
    {
        var schemas = doc.GetProperty("components").GetProperty("schemas");
        var node = Deref(doc.GetProperty("paths").GetProperty(path).GetProperty("get")
            .GetProperty("responses").GetProperty("200").GetProperty("content")
            .GetProperty("application/json").GetProperty("schema"), schemas);
        foreach (var step in envelopeChain)
        {
            node = Deref(node.GetProperty("properties").GetProperty(step), schemas);
        }

        if (array)
            node = Deref(node.GetProperty("items"), schemas);
        return ObjectKeys(node.GetProperty("properties"));
    }

    /// <summary>解引用:可空信封数据在 OpenAPI 3.1 里是 oneOf[null, $ref],取非 null 分支再递归。</summary>
    private static JsonElement Deref(JsonElement node, JsonElement schemas)
    {
        if (node.ValueKind != JsonValueKind.Object) return node;
        if (node.TryGetProperty("$ref", out var reference))
        {
            return schemas.GetProperty(reference.GetString()!.Split('/').Last());
        }

        foreach (var union in new[] { "oneOf", "anyOf" })
        {
            if (!node.TryGetProperty(union, out var options)) continue;
            var target = options.EnumerateArray().First(o =>
                !(o.TryGetProperty("type", out var type)
                  && type.ValueKind == JsonValueKind.String
                  && type.GetString() == "null"));
            return Deref(target, schemas);
        }

        return node;
    }

    private static string[] FirstObjectKeys(JsonElement array)
    {
        Assert.True(array.GetArrayLength() > 0, "种子应有至少一条下拉项");
        return ObjectKeys(array[0]);
    }

    private static string[] ObjectKeys(JsonElement value) =>
        value.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal).ToArray();
}
