using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using XsBigData.Api.Domain.Census;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 普查经营主体集成(2026-09-30 覆盖率批次 S2):增改删判据(地理域引用校验、目标不存在文案)、
/// 列表过滤(关键字命中名称/法人、地理域、产业、状态)与下拉项的仅启用口径。
/// 管理面写路径全走进程级复用 admin 会话。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class CensusEntityEndpointTests(ServerFixture fixture)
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

    private static async Task<JsonElement> FindRowAsync(SessionClient admin, string url, string name)
    {
        var body = await admin.GetEnvelopeAsync(url);
        Assert.True(body.Success, body.Message);
        return body.Data.GetProperty("items").EnumerateArray()
            .First(i => i.GetProperty("name").GetString() == name);
    }

    private async Task<int> CreateGeoAsync(string name)
    {
        var admin = await fixture.AdminAsync();
        Assert.True((await admin.PostEnvelopeAsync("/api/census/geographies", new { id = 0, name })).Success);
        var tree = await admin.GetEnvelopeAsync("/api/census/geographies/tree");
        Assert.True(tree.Success);
        return tree.Data.EnumerateArray().First(g => g.GetProperty("name").GetString() == name)
            .GetProperty("id").GetInt32();
    }

    [Fact]
    public async Task 经营主体_新增列表编辑删除全链()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var geoId = await CreateGeoAsync($"主体域-{marker}");

        var name = $"合作社-{marker}";
        var created = await PostAsync(admin, "/api/census/entities", new
        {
            name,
            geographyId = geoId,
            industry = "粮油",
            legalPerson = "王农民",
            area = 3200L,
            farmCode = "F-321",
            content = "原介绍",
            lon = "120.50",
            seedYieldTotal = 180L,
            entityType = "COMPANY4",
        });
        Assert.True(created.Success, created.Message);
        var id = created.Data.GetInt32();
        Assert.True(id > 0);

        var row = await FindRowAsync(admin, $"/api/census/entities?page=1&pageSize=50&keyword={Uri.EscapeDataString(name)}", name);
        Assert.Equal(id, row.GetProperty("id").GetInt32());
        Assert.Equal($"主体域-{marker}", row.GetProperty("geographyName").GetString());
        Assert.Equal("王农民", row.GetProperty("legalPerson").GetString());

        var edit = await admin.PutEnvelopeAsync($"/api/census/entities/{id}", new
        {
            name = $"合作社改-{marker}",
            geographyId = geoId,
            industry = "蔬菜",
            legalPerson = "李农妇",
            content = "",
        });
        Assert.True(edit.Success, edit.Message);
        var editedRow = await FindRowAsync(admin, $"/api/census/entities?page=1&pageSize=50&keyword={Uri.EscapeDataString($"合作社改-{marker}")}", $"合作社改-{marker}");
        Assert.Equal("李农妇", editedRow.GetProperty("legalPerson").GetString());
        Assert.Equal("原介绍", editedRow.GetProperty("content").GetString());
        Assert.Equal("F-321", editedRow.GetProperty("farmCode").GetString());
        Assert.Equal("120.50", editedRow.GetProperty("lon").GetString());
        Assert.Equal(180L, editedRow.GetProperty("seedYieldTotal").GetInt64());
        var filtered = await admin.GetEnvelopeAsync($"/api/census/entities?entityType=COMPANY4&state=true&keyword={marker}");
        Assert.Equal(1, filtered.Data.GetProperty("total").GetInt32());
        var other = await admin.GetEnvelopeAsync($"/api/census/entities?entityType=COMPANY6&keyword={marker}");
        Assert.Equal(0, other.Data.GetProperty("total").GetInt32());

        var removed = await DeleteAsync(admin, $"/api/census/entities/{id}");
        Assert.True(removed.Success, removed.Message);
        Assert.Equal("删除成功", removed.Message);

        var missing = await DeleteAsync(admin, $"/api/census/entities/{id}");
        Assert.False(missing.Success);
        Assert.Equal("经营主体不存在", missing.Message);
    }

    [Fact]
    public async Task 经营主体_新增与编辑_地理域引用判据()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();

        var badGeo = await PostAsync(admin, "/api/census/entities", new { name = $"悬空主体-{marker}", geographyId = 99999999 });
        Assert.False(badGeo.Success);
        Assert.Equal("所属地理域不存在", badGeo.Message);

        var missingEdit = await admin.PutEnvelopeAsync("/api/census/entities/99999999", new { name = $"幽灵主体-{marker}" });
        Assert.False(missingEdit.Success);
        Assert.Equal("经营主体不存在", missingEdit.Message);

        var name = $"待改主体-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/entities", new { name })).Success);
        var id = (await FindRowAsync(admin, $"/api/census/entities?page=1&pageSize=50&keyword={Uri.EscapeDataString(name)}", name))
            .GetProperty("id").GetInt32();

        var badEditGeo = await admin.PutEnvelopeAsync($"/api/census/entities/{id}", new { name, geographyId = 99999999 });
        Assert.False(badEditGeo.Success);
        Assert.Equal("所属地理域不存在", badEditGeo.Message);
    }

    [Fact]
    public async Task 经营主体_列表四维过滤_关键字地理域产业状态()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var geoA = await CreateGeoAsync($"过滤域甲-{marker}");
        var geoB = await CreateGeoAsync($"过滤域乙-{marker}");

        var nameA = $"甲主体-{marker}";
        var nameB = $"乙主体-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/entities", new { name = nameA, geographyId = geoA, industry = "粮油", legalPerson = "赵钱孙" })).Success);
        Assert.True((await PostAsync(admin, "/api/census/entities", new { name = nameB, geographyId = geoB, industry = "蔬菜", legalPerson = "孙李周" })).Success);

        // 直插一条停用主体:state=false 过滤的数据源
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            db.Add(new CensusEntity
            {
                Name = $"停用主体-{marker}",
                GeographyId = geoA,
                Industry = "粮油",
                State = false,
                CreatorId = 1,
                CreateTime = Infrastructure.BeijingClock.Now,
            });
            await db.SaveChangesAsync();
        }

        var byKeyword = await admin.GetEnvelopeAsync($"/api/census/entities?page=1&pageSize=50&keyword={Uri.EscapeDataString("赵钱孙")}");
        Assert.True(byKeyword.Success);
        Assert.Contains(byKeyword.Data.GetProperty("items").EnumerateArray(), i => i.GetProperty("name").GetString() == nameA);
        Assert.DoesNotContain(byKeyword.Data.GetProperty("items").EnumerateArray(), i => i.GetProperty("name").GetString() == nameB);

        var byGeo = await admin.GetEnvelopeAsync($"/api/census/entities?page=1&pageSize=50&geographyId={geoA}");
        Assert.True(byGeo.Success);
        var geoItems = byGeo.Data.GetProperty("items").EnumerateArray().ToList();
        Assert.Contains(geoItems, i => i.GetProperty("name").GetString() == nameA);
        Assert.DoesNotContain(geoItems, i => i.GetProperty("name").GetString() == nameB);

        var byIndustry = await admin.GetEnvelopeAsync($"/api/census/entities?page=1&pageSize=50&industry={Uri.EscapeDataString("蔬菜")}");
        Assert.True(byIndustry.Success);
        var industryItems = byIndustry.Data.GetProperty("items").EnumerateArray().ToList();
        Assert.Contains(industryItems, i => i.GetProperty("name").GetString() == nameB);
        Assert.DoesNotContain(industryItems, i => i.GetProperty("name").GetString() == nameA);

        var byState = await admin.GetEnvelopeAsync($"/api/census/entities?page=1&pageSize=50&state=false&keyword={Uri.EscapeDataString(marker)}");
        Assert.True(byState.Success);
        var stateItems = byState.Data.GetProperty("items").EnumerateArray().ToList();
        Assert.Contains(stateItems, i => i.GetProperty("name").GetString() == $"停用主体-{marker}");
        Assert.DoesNotContain(stateItems, i => i.GetProperty("name").GetString() == nameA);
    }

    [Fact]
    public async Task 经营主体_下拉项仅含启用并按过滤收敛()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var geoA = await CreateGeoAsync($"下拉域-{marker}");

        var nameA = $"下拉甲-{marker}";
        Assert.True((await PostAsync(admin, "/api/census/entities", new { name = nameA, geographyId = geoA, industry = "粮油" })).Success);

        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<XsBigDataDbContext>();
            db.Add(new CensusEntity
            {
                Name = $"下拉停用-{marker}",
                GeographyId = geoA,
                Industry = "粮油",
                State = false,
                CreatorId = 1,
                CreateTime = Infrastructure.BeijingClock.Now,
            });
            await db.SaveChangesAsync();
        }

        var items = await admin.GetEnvelopeAsync($"/api/census/entities/items?geographyId={geoA}");
        Assert.True(items.Success);
        var names = items.Data.EnumerateArray().Select(i => i.GetProperty("name").GetString()).ToList();
        Assert.Contains(nameA, names);
        Assert.DoesNotContain($"下拉停用-{marker}", names);

        var byIndustry = await admin.GetEnvelopeAsync($"/api/census/entities/items?geographyId={geoA}&industry={Uri.EscapeDataString("畜牧")}");
        Assert.True(byIndustry.Success);
        Assert.Empty(byIndustry.Data.EnumerateArray());
    }
}
