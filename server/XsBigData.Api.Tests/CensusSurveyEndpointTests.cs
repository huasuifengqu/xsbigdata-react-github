using System.Net;
using System.Text.Json;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 普查统计数字族集成(2026-09-30 覆盖率批次 S2):年度统计/产业面积/品种普查/土地占比/
/// 产值排行五表同构链路的增改删与列表过滤、引用判据(地理域/品种)、
/// 编辑按请求补校验(M-9:仅持新增权限的账号编辑一律 403;编辑时行政区划不存在一律 403)。
/// 管理面写路径全走进程级复用 admin 会话;受限账号经 ScreenSeedHelpers 作用域账号缓存会话。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class CensusSurveyEndpointTests(ServerFixture fixture)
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

    private async Task<int> CreateGeoAsync(string name)
    {
        var admin = await fixture.AdminAsync();
        Assert.True((await admin.PostEnvelopeAsync("/api/census/geographies", new { id = 0, name })).Success);
        var tree = await admin.GetEnvelopeAsync("/api/census/geographies/tree");
        Assert.True(tree.Success);
        return tree.Data.EnumerateArray().First(g => g.GetProperty("name").GetString() == name)
            .GetProperty("id").GetInt32();
    }

    /// <summary>仅持 censusSurvey:add 的作用域账号(进程级缓存会话)。</summary>
    private Task<SessionClient> SurveyAddOnlyAsync(string marker) =>
        fixture.CreateScopedUserAsync(marker, ["censusSurvey:add"]);

    /// <summary>仅持 censusCatalog:add 的作用域账号(进程级缓存会话)。</summary>
    private Task<SessionClient> CatalogAddOnlyAsync(string marker) =>
        fixture.CreateScopedUserAsync(marker, ["censusCatalog:add"]);

    [Fact]
    public async Task 年度统计_增改删全链与三维过滤()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var geoId = await CreateGeoAsync($"统计域-{marker}");
        var industry = $"粮油{marker}";

        var save = await PostAsync(admin, "/api/census/annual-stats", new
        {
            id = 0,
            geographyId = geoId,
            industry,
            year = 2032,
            outputValue = 120000L,
            yield = 34000L,
            area = 8800L,
        });
        Assert.True(save.Success, save.Message);

        var listed = await admin.GetEnvelopeAsync($"/api/census/annual-stats?page=1&pageSize=50&year=2032&industry={Uri.EscapeDataString(industry)}&geographyId={geoId}");
        Assert.True(listed.Success, listed.Message);
        var row = listed.Data.GetProperty("items").EnumerateArray().First();
        Assert.Equal($"统计域-{marker}", row.GetProperty("geographyName").GetString());
        Assert.Equal(120000, row.GetProperty("outputValue").GetInt64());
        var id = row.GetProperty("id").GetInt32();

        var edit = await PostAsync(admin, "/api/census/annual-stats", new
        {
            id,
            geographyId = geoId,
            industry,
            year = 2032,
            outputValue = 130000L,
            yield = 34000L,
            area = 8800L,
        });
        Assert.True(edit.Success, edit.Message);
        var edited = await admin.GetEnvelopeAsync($"/api/census/annual-stats?page=1&pageSize=50&year=2032&industry={Uri.EscapeDataString(industry)}");
        Assert.Equal(130000, edited.Data.GetProperty("items").EnumerateArray().First().GetProperty("outputValue").GetInt64());

        Assert.True((await DeleteAsync(admin, $"/api/census/annual-stats/{id}")).Success);
        var missing = await DeleteAsync(admin, $"/api/census/annual-stats/{id}");
        Assert.False(missing.Success);
        Assert.Equal("记录不存在", missing.Message);
    }

    [Fact]
    public async Task 年度统计_编辑_仅持新增权限与行政区划不存在均403()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var industry = $"门禁{marker}";
        Assert.True((await PostAsync(admin, "/api/census/annual-stats", new { id = 0, industry, year = 2033 })).Success);
        var id = (await admin.GetEnvelopeAsync($"/api/census/annual-stats?page=1&pageSize=50&industry={Uri.EscapeDataString(industry)}"))
            .Data.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt32();

        // M-9:仅持新增权限的账号编辑既有记录 → 403(信封之外的纯 Forbid)
        var addOnly = await SurveyAddOnlyAsync(marker);
        var denied = await addOnly.PostJsonAsync("/api/census/annual-stats", new
        {
            id,
            industry,
            year = 2033,
            outputValue = 1L,
            yield = 1L,
            area = 1L,
        });
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);

        // B13:编辑时行政区划不存在 → 权限闸之后的引用校验同样 403,不再落 FK 500
        var adminRes = await admin.PostJsonAsync("/api/census/annual-stats", new
        {
            id,
            geographyId = 99999999,
            industry,
            year = 2033,
        });
        Assert.Equal(HttpStatusCode.Forbidden, adminRes.StatusCode);
    }

    [Fact]
    public async Task 产业面积_增改删全链与过滤()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var geoId = await CreateGeoAsync($"产面域-{marker}");
        var industry = $"蔬菜{marker}";

        Assert.True((await PostAsync(admin, "/api/census/industrial-areas", new { id = 0, geographyId = geoId, industry, area = 6600L })).Success);
        var listed = await admin.GetEnvelopeAsync($"/api/census/industrial-areas?page=1&pageSize=50&geographyId={geoId}&industry={Uri.EscapeDataString(industry)}");
        Assert.True(listed.Success);
        var row = listed.Data.GetProperty("items").EnumerateArray().First();
        Assert.Equal(6600, row.GetProperty("area").GetInt64());
        Assert.Equal($"产面域-{marker}", row.GetProperty("geographyName").GetString());
        var id = row.GetProperty("id").GetInt32();

        Assert.True((await PostAsync(admin, "/api/census/industrial-areas", new { id, geographyId = geoId, industry, area = 7700L })).Success);
        var edited = await admin.GetEnvelopeAsync($"/api/census/industrial-areas?page=1&pageSize=50&geographyId={geoId}");
        Assert.Equal(7700, edited.Data.GetProperty("items").EnumerateArray().First().GetProperty("area").GetInt64());

        Assert.True((await DeleteAsync(admin, $"/api/census/industrial-areas/{id}")).Success);
        var missing = await DeleteAsync(admin, $"/api/census/industrial-areas/{id}");
        Assert.False(missing.Success);
        Assert.Equal("记录不存在", missing.Message);

        // 编辑时行政区划不存在 → 403
        Assert.True((await PostAsync(admin, "/api/census/industrial-areas", new { id = 0, industry, area = 10L })).Success);
        var newId = (await admin.GetEnvelopeAsync($"/api/census/industrial-areas?page=1&pageSize=50&industry={Uri.EscapeDataString(industry)}"))
            .Data.GetProperty("items").EnumerateArray().First(i => i.GetProperty("geographyId").ValueKind == JsonValueKind.Null)
            .GetProperty("id").GetInt32();
        var badGeoEdit = await admin.PostJsonAsync("/api/census/industrial-areas", new { id = newId, geographyId = 99999999, industry, area = 10L });
        Assert.Equal(HttpStatusCode.Forbidden, badGeoEdit.StatusCode);
    }

    [Fact]
    public async Task 品种普查_新增引用判据_增改删全链与过滤()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var geoId = await CreateGeoAsync($"品普域-{marker}");
        var plantName = $"品普作物-{marker}";
        Assert.True((await admin.PostEnvelopeAsync("/api/census/plants", new { id = 0, name = plantName })).Success);
        var plantId = (await admin.GetEnvelopeAsync($"/api/census/plants?page=1&pageSize=50&keyword={Uri.EscapeDataString(plantName)}"))
            .Data.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt32();

        // 引用判据:地理域/品种不存在 → 业务文案(非 FK 500)
        var badGeo = await PostAsync(admin, "/api/census/variety-surveys", new { id = 0, geographyId = 99999999, industry = "1", year = 2034 });
        Assert.False(badGeo.Success);
        Assert.Equal("地理域不存在", badGeo.Message);
        var badPlant = await PostAsync(admin, "/api/census/variety-surveys", new { id = 0, plantItemId = 99999999, industry = "1", year = 2034 });
        Assert.False(badPlant.Success);
        Assert.Equal("品种不存在", badPlant.Message);

        var industry = $"2{marker[..4]}";
        Assert.True((await PostAsync(admin, "/api/census/variety-surveys", new
        {
            id = 0,
            geographyId = geoId,
            plantItemId = plantId,
            industry,
            year = 2034,
            outputValue = 500L,
            yield = 200L,
            area = 88L,
        })).Success);
        var listed = await admin.GetEnvelopeAsync($"/api/census/variety-surveys?page=1&pageSize=50&year=2034&industry={Uri.EscapeDataString(industry)}&geographyId={geoId}");
        Assert.True(listed.Success);
        var row = listed.Data.GetProperty("items").EnumerateArray().First();
        Assert.Equal(plantName, row.GetProperty("plantItemName").GetString());
        Assert.Equal($"品普域-{marker}", row.GetProperty("geographyName").GetString());
        var id = row.GetProperty("id").GetInt32();

        Assert.True((await PostAsync(admin, "/api/census/variety-surveys", new
        {
            id,
            geographyId = geoId,
            plantItemId = plantId,
            industry,
            year = 2034,
            area = 99L,
        })).Success);
        var edited = await admin.GetEnvelopeAsync($"/api/census/variety-surveys?page=1&pageSize=50&year=2034&industry={Uri.EscapeDataString(industry)}");
        Assert.Equal(99, edited.Data.GetProperty("items").EnumerateArray().First().GetProperty("area").GetInt64());

        Assert.True((await DeleteAsync(admin, $"/api/census/variety-surveys/{id}")).Success);
        var missing = await DeleteAsync(admin, $"/api/census/variety-surveys/{id}");
        Assert.False(missing.Success);
        Assert.Equal("记录不存在", missing.Message);
    }

    [Fact]
    public async Task 品种普查_编辑_仅持新增权限403()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var industry = $"品普门禁{marker[..4]}";
        Assert.True((await PostAsync(admin, "/api/census/variety-surveys", new { id = 0, industry, year = 2035 })).Success);
        var id = (await admin.GetEnvelopeAsync($"/api/census/variety-surveys?page=1&pageSize=50&industry={Uri.EscapeDataString(industry)}"))
            .Data.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt32();

        var addOnly = await SurveyAddOnlyAsync(marker);
        var denied = await addOnly.PostJsonAsync("/api/census/variety-surveys", new { id, industry, year = 2035, area = 1L });
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
    }

    [Fact]
    public async Task 土地占比_增改删全链()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var town = $"云山镇-{marker}";

        Assert.True((await PostAsync(admin, "/api/census/land-proportions", new { id = 0, townName = town, area = 4400L })).Success);
        var listed = await admin.GetEnvelopeAsync("/api/census/land-proportions?page=1&pageSize=100");
        Assert.True(listed.Success);
        var row = listed.Data.GetProperty("items").EnumerateArray()
            .First(i => i.GetProperty("townName").GetString() == town);
        Assert.Equal(4400, row.GetProperty("area").GetInt64());
        var id = row.GetProperty("id").GetInt32();

        Assert.True((await PostAsync(admin, "/api/census/land-proportions", new { id, townName = town, area = 5500L })).Success);
        var edited = await admin.GetEnvelopeAsync("/api/census/land-proportions?page=1&pageSize=100");
        Assert.Equal(5500, edited.Data.GetProperty("items").EnumerateArray()
            .First(i => i.GetProperty("townName").GetString() == town).GetProperty("area").GetInt64());

        Assert.True((await DeleteAsync(admin, $"/api/census/land-proportions/{id}")).Success);
        var missing = await DeleteAsync(admin, $"/api/census/land-proportions/{id}");
        Assert.False(missing.Success);
        Assert.Equal("记录不存在", missing.Message);
    }

    [Fact]
    public async Task 产值排行_增改删全链()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var industry = $"渔业{marker}";

        Assert.True((await PostAsync(admin, "/api/census/output-rankings", new { id = 0, industry, outputValue = 81000L })).Success);
        var listed = await admin.GetEnvelopeAsync($"/api/census/output-rankings?page=1&pageSize=50&industry={Uri.EscapeDataString(industry)}");
        Assert.True(listed.Success);
        var row = listed.Data.GetProperty("items").EnumerateArray().First();
        Assert.Equal(81000, row.GetProperty("outputValue").GetInt64());
        var id = row.GetProperty("id").GetInt32();

        Assert.True((await PostAsync(admin, "/api/census/output-rankings", new { id, industry, outputValue = 92000L })).Success);
        var edited = await admin.GetEnvelopeAsync($"/api/census/output-rankings?page=1&pageSize=50&industry={Uri.EscapeDataString(industry)}");
        Assert.Equal(92000, edited.Data.GetProperty("items").EnumerateArray().First().GetProperty("outputValue").GetInt64());

        Assert.True((await DeleteAsync(admin, $"/api/census/output-rankings/{id}")).Success);
        var missing = await DeleteAsync(admin, $"/api/census/output-rankings/{id}");
        Assert.False(missing.Success);
        Assert.Equal("记录不存在", missing.Message);
    }

    [Fact]
    public async Task 目录族_编辑_仅持新增权限一律403()
    {
        var marker = ScreenSeedHelpers.NewMarker();
        var admin = await fixture.AdminAsync();
        var addOnly = await CatalogAddOnlyAsync(marker);

        // 地理域:先由 admin 造一条,add-only 账号尝试改名 → 403
        Assert.True((await admin.PostEnvelopeAsync("/api/census/geographies", new { id = 0, name = $"目录门禁域-{marker}" })).Success);
        var geoId = (await admin.GetEnvelopeAsync("/api/census/geographies/tree")).Data.EnumerateArray()
            .First(g => g.GetProperty("name").GetString() == $"目录门禁域-{marker}")
            .GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.Forbidden,
            (await addOnly.PostJsonAsync("/api/census/geographies", new { id = geoId, name = "改不得" })).StatusCode);

        // 品种类别:同闸
        Assert.True((await admin.PostEnvelopeAsync("/api/census/plants/categories", new { id = 0, name = $"目录门禁类-{marker}" })).Success);
        var catId = (await admin.GetEnvelopeAsync("/api/census/plants/categories")).Data.EnumerateArray()
            .First(c => c.GetProperty("name").GetString() == $"目录门禁类-{marker}")
            .GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.Forbidden,
            (await addOnly.PostJsonAsync("/api/census/plants/categories", new { id = catId, name = "改不得" })).StatusCode);

        // 品种库:同闸
        Assert.True((await admin.PostEnvelopeAsync("/api/census/plants", new { id = 0, name = $"目录门禁品种-{marker}" })).Success);
        var plantId = (await admin.GetEnvelopeAsync($"/api/census/plants?page=1&pageSize=50&keyword={Uri.EscapeDataString($"目录门禁品种-{marker}")}"))
            .Data.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.Forbidden,
            (await addOnly.PostJsonAsync("/api/census/plants", new { id = plantId, name = "改不得" })).StatusCode);
    }
}
