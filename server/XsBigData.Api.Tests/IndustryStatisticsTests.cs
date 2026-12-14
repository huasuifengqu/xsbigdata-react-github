using Npgsql;
using Xunit;

namespace XsBigData.Api.Tests;

[Collection(ServerFixture.CollectionName)]
public class IndustryStatisticsTests(ServerFixture fixture)
{
    [Fact]
    public async Task 产业年报保留实际年份和单位_排除停用行_年度预测单独取数()
    {
        await using var connection = new NpgsqlConnection(fixture.ConnectionString);
        await connection.OpenAsync(TestContext.Current.CancellationToken);
        await using var seed = new NpgsqlCommand("""
            CREATE TABLE legacy_mirror.yf_propertyinfo_tbl (
                propertyclass text, year text, yield bigint, state smallint, memo text);
            INSERT INTO legacy_mirror.yf_propertyinfo_tbl VALUES
                ('1','2017',12609,1,'吨'),('1','2023',12,1,'吨'),('1','2023',8,1,'吨'),
                ('1','2022',10,9,'公斤'),('1','未知',99,1,'吨'),('4','2021',618,1,'万枝');
            CREATE TABLE legacy_mirror.yf_production_budget_tbl (
                plantitem_id int, cycle int, totalnum int, state smallint, cycletype int, unit text);
            INSERT INTO legacy_mirror.yf_production_budget_tbl VALUES
                (2,2021,6500,1,3,'公斤'),(2,2022,3000,9,3,'公斤'),(2,2021,90,1,2,'公斤');
            """, connection);
        await seed.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
        var client = await fixture.AdminAsync();
        const string path = "/api/statistics/industry-yields?industry=";
        var grain = await client.GetEnvelopeAsync(path + Uri.EscapeDataString("粮油"));
        Assert.True(grain.Success, grain.Message);
        Assert.Equal(2, grain.Data.GetArrayLength());
        Assert.Equal(2017, grain.Data[0].GetProperty("year").GetInt32());
        Assert.Equal(2023, grain.Data[1].GetProperty("year").GetInt32());
        Assert.Equal(20, grain.Data[1].GetProperty("yield").GetInt64());
        Assert.Equal("吨", grain.Data[1].GetProperty("unit").GetString());
        var flowers = await client.GetEnvelopeAsync(path + "4");
        Assert.Equal("万枝", flowers.Data[0].GetProperty("unit").GetString());
        var vegetables = await client.GetEnvelopeAsync(path + "2");
        Assert.Empty(vegetables.Data.EnumerateArray());
        var prediction = await client.GetEnvelopeAsync(path + "2&forecast=true");
        var row = Assert.Single(prediction.Data.EnumerateArray());
        Assert.Equal(6500, row.GetProperty("yield").GetInt64());
        Assert.Equal("公斤", row.GetProperty("unit").GetString());
    }

    [Fact]
    public async Task 产业面积默认只取首个地区_可改查镇域且不会重复累计()
    {
        await using var connection = new NpgsqlConnection(fixture.ConnectionString);
        await connection.OpenAsync(TestContext.Current.CancellationToken);
        await using var seed = new NpgsqlCommand("""
            WITH regions AS (
                INSERT INTO census_geographies(name, area, sort_order, state, create_time)
                VALUES ('测试区',0,-11,true,now()),('测试镇',0,-10,true,now())
                RETURNING id, name
            )
            INSERT INTO census_industrial_areas(geography_id,industry,area,sort_order,state,create_time)
            SELECT id,'粮油',CASE WHEN name='测试区' THEN 36906 ELSE 34800 END,0,true,now()
            FROM regions;
            INSERT INTO census_output_rankings(industry,output_value,sort_order,state,create_time,memo)
            VALUES ('粮油',2904,0,true,now(),'2021'),('茶果',2688,0,true,now(),'无年份');
            INSERT INTO census_entities(name,industry,entity_type,varieties,area,sort_order,state,create_time)
            VALUES ('同一主体','1','TEST-GREEN','水稻',0,0,true,now()),
                   ('同一主体','1','TEST-GREEN','小麦',0,0,true,now())
            """, connection);
        await seed.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
        var client = await fixture.AdminAsync();
        var overview = await client.GetEnvelopeAsync("/api/statistics/screen-overview");
        Assert.True(overview.Success, overview.Message);
        Assert.Contains(overview.Data.GetProperty("entitiesStats").EnumerateArray(),
            r => r.GetProperty("entityType").GetString() == "TEST-GREEN" && r.GetProperty("count").GetInt32() == 1);
        var rankings = overview.Data.GetProperty("outputRankings");
        Assert.Contains(rankings.EnumerateArray(), r => r.GetProperty("year").ToString() == "2021");
        Assert.Contains(rankings.EnumerateArray(), r => r.GetProperty("year").ValueKind == System.Text.Json.JsonValueKind.Null);
        var regions = overview.Data.GetProperty("areaRegions");
        Assert.Equal("测试区", regions[0].GetProperty("name").GetString());
        Assert.Equal(36906, overview.Data.GetProperty("industryAreas")[0].GetProperty("area").GetInt64());
        var townId = regions[1].GetProperty("geographyId").GetInt32();
        var town = await client.GetEnvelopeAsync($"/api/statistics/industry-areas?geographyId={townId}");
        Assert.Equal(34800, town.Data[0].GetProperty("area").GetInt64());
    }
}
