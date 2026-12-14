using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 普查目录族集成(2026-09-30 覆盖率批次 S2):地理域树 / 品种类别树 / 品种库的
/// 增改判据(父级存在性、上级不能是自身、编辑目标不存在)、删除外键守卫文案
/// (子域/普查数据、子类/品种、普查记录)与清空后可删的全链。
/// 管理面写路径全走进程级复用 admin 会话(权限 censusCatalog:* 全量持有)。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class CensusCatalogEndpointTests(ServerFixture fixture)
{
    private readonly record struct EnvelopeHolder(bool Success, string? Message, JsonElement Data);

    private static async Task<EnvelopeHolder> PostAsync(SessionClient client, string url, object payload)
    {
        var res = await client.PostJsonAsync(url, payload);
        var body = await res.ReadEnvelopeAsync();
        return new EnvelopeHolder(body.Success, body.Message, body.Data);
    }

    private static async Task<EnvelopeHolder> DeleteAsync(SessionClient client, string url)
    {
        var res = await client.DeleteAsync(url);
        var body = await res.ReadEnvelopeAsync();
        return new EnvelopeHolder(body.Success, body.Message, body.Data);
    }

    private static async Task<JsonElement> GeoTreeAsync(SessionClient admin)
    {
        var body = await admin.GetEnvelopeAsync("/api/census/geographies/tree");
        Assert.True(body.Success, body.Message);
        return body.Data;
    }

    private static JsonElement FindByName(JsonElement nodes, string name) =>
        nodes.EnumerateArray().FirstOrDefault(n => n.GetProperty("name").GetString() == name);

    private static int IdOf(JsonElement node) => node.GetProperty("id").GetInt32();

    private static async Task<int> CreateGeoAsync(SessionClient admin, string name, int? parentId = null)
    {
        var saved = await PostAsync(admin, "/api/census/geographies", new { id = 0, parentId, name });
        Assert.True(saved.Success, saved.Message);
        var id = IdOf(FindByName(await GeoTreeAsync(admin), name));
        Assert.True(id > 0, $"地理域未出现在树中:{name}");
        return id;
    }

    [Fact]
    public async Task 地理域_新增编辑回显_父域校验三连()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();

        var rootName = $"地市-{marker}";
        var root = await PostAsync(admin, "/api/census/geographies", new { id = 0, name = rootName, area = 12345L, sortOrder = 3 });
        Assert.True(root.Success, root.Message);
        var rootId = IdOf(FindByName(await GeoTreeAsync(admin), rootName));
        Assert.True(rootId > 0, "新增地理域必须出现在树中");

        var childName = $"区县-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/geographies", new { id = 0, parentId = rootId, name = childName, sortOrder = 1 })).Success);
        var childRow = FindByName(await GeoTreeAsync(admin), childName);
        Assert.Equal(rootId, childRow.GetProperty("parentId").GetInt32());

        // 编辑:改名 + 排序调整,树按最新值回显
        var renamed = $"区县改-{marker}";
        var edit = await PostAsync(admin, "/api/census/geographies", new { id = IdOf(childRow), parentId = rootId, name = renamed, sortOrder = 9 });
        Assert.True(edit.Success, edit.Message);
        Assert.Equal(9, FindByName(await GeoTreeAsync(admin), renamed).GetProperty("sortOrder").GetInt32());

        // 父域判据:上级不存在 / 上级是自身 / 编辑目标不存在
        var badParent = await PostAsync(admin, "/api/census/geographies", new { id = 0, parentId = 99999999, name = $"悬空-{marker}" });
        Assert.False(badParent.Success);
        Assert.Equal("上级地理域不存在", badParent.Message);

        var childId = IdOf(FindByName(await GeoTreeAsync(admin), renamed));
        var selfParent = await PostAsync(admin, "/api/census/geographies", new { id = childId, parentId = childId, name = renamed });
        Assert.False(selfParent.Success);
        Assert.Equal("上级不能是自身", selfParent.Message);

        var missing = await PostAsync(admin, "/api/census/geographies", new { id = 99999999, name = $"幽灵-{marker}" });
        Assert.False(missing.Success);
        Assert.Equal("地理域不存在", missing.Message);
    }

    [Fact]
    public async Task 地理域_删除_子域清空后可删_再删业务文案()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var rootId = await CreateGeoAsync(admin, $"母域-{marker}");
        await CreateGeoAsync(admin, $"子域-{marker}", rootId);

        var guarded = await DeleteAsync(admin, $"/api/census/geographies/{rootId}");
        Assert.False(guarded.Success);
        Assert.Equal("该地理域下仍有子域或普查数据,请先处理", guarded.Message);

        var childId = IdOf(FindByName(await GeoTreeAsync(admin), $"子域-{marker}"));
        Assert.True((await DeleteAsync(admin, $"/api/census/geographies/{childId}")).Success);
        var removed = await DeleteAsync(admin, $"/api/census/geographies/{rootId}");
        Assert.True(removed.Success, removed.Message);
        Assert.Equal("删除成功", removed.Message);

        var missing = await DeleteAsync(admin, $"/api/census/geographies/{rootId}");
        Assert.False(missing.Success);
        Assert.Equal("地理域不存在", missing.Message);
    }

    [Fact]
    public async Task 地理域_被经营主体引用时删除被拒()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var geoId = await CreateGeoAsync(admin, $"被引域-{marker}");

        var entity = await admin.PostEnvelopeAsync("/api/census/entities", new { name = $"引用主体-{marker}", geographyId = geoId });
        Assert.True(entity.Success, entity.Message);

        var guarded = await DeleteAsync(admin, $"/api/census/geographies/{geoId}");
        Assert.False(guarded.Success);
        Assert.Equal("该地理域下仍有子域或普查数据,请先处理", guarded.Message);

        Assert.True((await DeleteAsync(admin, $"/api/census/entities/{entity.Data.GetInt32()}")).Success);
        Assert.True((await DeleteAsync(admin, $"/api/census/geographies/{geoId}")).Success);
    }

    [Fact]
    public async Task 品种类别_新增编辑与父类校验()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();

        var parentName = $"粮油类-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/plants/categories", new { id = 0, name = parentName, isLeaf = false })).Success);
        var tree = await admin.GetEnvelopeAsync("/api/census/plants/categories");
        Assert.True(tree.Success, tree.Message);
        var parentId = IdOf(FindByName(tree.Data, parentName));
        Assert.True(parentId > 0, "新增类别必须出现在类别树中");

        var childName = $"稻麦类-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/plants/categories", new { id = 0, parentId, name = childName })).Success);
        var childId = IdOf(FindByName((await admin.GetEnvelopeAsync("/api/census/plants/categories")).Data, childName));

        var cycle = await PostAsync(admin, "/api/census/plants/categories", new { id = parentId, parentId = childId, name = "循环" });
        Assert.False(cycle.Success);
        Assert.Equal("上级不能是下级类别", cycle.Message);

        var badParent = await PostAsync(admin, "/api/census/plants/categories", new { id = 0, parentId = 99999999, name = $"悬空类-{marker}" });
        Assert.False(badParent.Success);
        Assert.Equal("上级类别不存在", badParent.Message);

        var selfParent = await PostAsync(admin, "/api/census/plants/categories", new { id = childId, parentId = childId, name = childName });
        Assert.False(selfParent.Success);
        Assert.Equal("上级不能是自身", selfParent.Message);

        var missing = await PostAsync(admin, "/api/census/plants/categories", new { id = 99999999, name = $"幽灵类-{marker}" });
        Assert.False(missing.Success);
        Assert.Equal("类别不存在", missing.Message);

        var renamed = $"稻麦类改-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/plants/categories", new { id = childId, parentId, name = renamed, isLeaf = true })).Success);
        Assert.DoesNotContain((await admin.GetEnvelopeAsync("/api/census/plants/categories")).Data.EnumerateArray(),
            n => n.GetProperty("name").GetString() == childName);
    }

    [Fact]
    public async Task 品种类别_删除_子类与品种清空后可删()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var parentName = $"删除守卫类-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/plants/categories", new { id = 0, name = parentName, isLeaf = false })).Success);
        var parentId = IdOf(FindByName((await admin.GetEnvelopeAsync("/api/census/plants/categories")).Data, parentName));

        // 子类存在:拒删
        Assert.True((await PostAsync(admin, "/api/census/plants/categories", new { id = 0, parentId, name = $"子类-{marker}" })).Success);
        var guarded = await DeleteAsync(admin, $"/api/census/plants/categories/{parentId}");
        Assert.False(guarded.Success);
        Assert.Equal("该类别下仍有子类或品种,请先处理", guarded.Message);

        // 子类清空但品种存在:仍拒删
        var childId = IdOf(FindByName((await admin.GetEnvelopeAsync("/api/census/plants/categories")).Data, $"子类-{marker}"));
        Assert.True((await DeleteAsync(admin, $"/api/census/plants/categories/{childId}")).Success);
        Assert.True((await PostAsync(admin, "/api/census/plants", new { id = 0, name = $"守卫品种-{marker}", categoryId = parentId })).Success);
        var guardedByPlant = await DeleteAsync(admin, $"/api/census/plants/categories/{parentId}");
        Assert.False(guardedByPlant.Success);
        Assert.Equal("该类别下仍有子类或品种,请先处理", guardedByPlant.Message);

        // 清空后可删
        var plantId = (await admin.GetEnvelopeAsync($"/api/census/plants?page=1&pageSize=50&keyword={Uri.EscapeDataString($"守卫品种-{marker}")}"))
            .Data.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt32();
        Assert.True((await DeleteAsync(admin, $"/api/census/plants/{plantId}")).Success);
        Assert.True((await DeleteAsync(admin, $"/api/census/plants/categories/{parentId}")).Success);

        var missing = await DeleteAsync(admin, $"/api/census/plants/categories/{parentId}");
        Assert.False(missing.Success);
        Assert.Equal("类别不存在", missing.Message);
    }

    [Fact]
    public async Task 品种库_列表过滤与下拉仅含启用项()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();

        var catName = $"水产类-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/plants/categories", new { id = 0, name = catName })).Success);
        var catId = IdOf(FindByName((await admin.GetEnvelopeAsync("/api/census/plants/categories")).Data, catName));

        var inCategory = $"河蟹-{marker}";
        var free = $"散养鸡-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/plants", new { id = 0, name = inCategory, categoryId = catId, year = 2031, outputValue = 100L })).Success);
        Assert.True((await PostAsync(admin, "/api/census/plants", new { id = 0, name = free })).Success);

        // 直插一条停用品种:下拉必须排除(列表不过滤状态,管理页仍可见)
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigData.Api.Infrastructure.Data.XsBigDataDbContext>();
            db.Add(new XsBigData.Api.Domain.Census.CensusPlantItem
            {
                Name = $"停用品种-{marker}",
                CategoryId = catId,
                State = false,
                CreateTime = Infrastructure.BeijingClock.Now,
            });
            await db.SaveChangesAsync();
        }

        var list = await admin.GetEnvelopeAsync($"/api/census/plants?page=1&pageSize=50&keyword={Uri.EscapeDataString(marker)}");
        Assert.True(list.Success);
        var items = list.Data.GetProperty("items").EnumerateArray().ToList();
        Assert.Equal(3, items.Count);
        Assert.Contains(items, i => i.GetProperty("categoryName").GetString() == catName);

        var byCategory = await admin.GetEnvelopeAsync($"/api/census/plants?page=1&pageSize=50&categoryId={catId}");
        Assert.True(byCategory.Success);
        Assert.Equal(2, byCategory.Data.GetProperty("items").EnumerateArray().Count());

        var dropdown = await admin.GetEnvelopeAsync($"/api/census/plants/items?categoryId={catId}");
        Assert.True(dropdown.Success);
        var dropdownNames = dropdown.Data.EnumerateArray().Select(n => n.GetProperty("name").GetString()).ToList();
        Assert.Contains(inCategory, dropdownNames);
        Assert.DoesNotContain($"停用品种-{marker}", dropdownNames);
    }

    [Fact]
    public async Task 品种库_新增编辑_类别与目标判据()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();

        var badCategory = await PostAsync(admin, "/api/census/plants", new { id = 0, name = $"悬空品种-{marker}", categoryId = 99999999 });
        Assert.False(badCategory.Success);
        Assert.Equal("品种类别不存在", badCategory.Message);

        var missing = await PostAsync(admin, "/api/census/plants", new { id = 99999999, name = $"幽灵品种-{marker}" });
        Assert.False(missing.Success);
        Assert.Equal("品种不存在", missing.Message);

        var name = $"可改品种-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/plants", new { id = 0, name, unitValue = "万元", unitYield = "斤", sortOrder = 7 })).Success);
        var id = (await admin.GetEnvelopeAsync($"/api/census/plants?page=1&pageSize=50&keyword={Uri.EscapeDataString(name)}"))
            .Data.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt32();

        var renamed = $"已改品种-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/plants", new { id, name = renamed, yield = 55L, memo = "改" })).Success);
        var row = (await admin.GetEnvelopeAsync($"/api/census/plants?page=1&pageSize=50&keyword={Uri.EscapeDataString(renamed)}"))
            .Data.GetProperty("items").EnumerateArray().First();
        Assert.Equal(55, row.GetProperty("yield").GetInt64());
        Assert.Equal("万元", row.GetProperty("unitValue").GetString());
        Assert.Equal("斤", row.GetProperty("unitYield").GetString());
        Assert.Equal(7, row.GetProperty("sortOrder").GetInt32());
    }

    [Fact]
    public async Task 品种库_被普查记录引用时删除被拒_清空后可删()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var name = $"被引品种-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/plants", new { id = 0, name })).Success);
        var plantId = (await admin.GetEnvelopeAsync($"/api/census/plants?page=1&pageSize=50&keyword={Uri.EscapeDataString(name)}"))
            .Data.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt32();

        var survey = await admin.PostEnvelopeAsync("/api/census/variety-surveys", new
        {
            id = 0,
            plantItemId = plantId,
            industry = "1",
            year = 2031,
            area = 66L,
        });
        Assert.True(survey.Success, survey.Message);

        var guarded = await DeleteAsync(admin, $"/api/census/plants/{plantId}");
        Assert.False(guarded.Success);
        Assert.Equal("该品种仍有品种普查记录,请先处理", guarded.Message);

        var surveyId = (await admin.GetEnvelopeAsync("/api/census/variety-surveys?page=1&pageSize=50&year=2031"))
            .Data.GetProperty("items").EnumerateArray()
            .First(i => i.GetProperty("plantItemName").GetString() == name)
            .GetProperty("id").GetInt32();
        Assert.True((await DeleteAsync(admin, $"/api/census/variety-surveys/{surveyId}")).Success);
        Assert.True((await DeleteAsync(admin, $"/api/census/plants/{plantId}")).Success);

        var missing = await DeleteAsync(admin, $"/api/census/plants/{plantId}");
        Assert.False(missing.Success);
        Assert.Equal("品种不存在", missing.Message);
    }
}
