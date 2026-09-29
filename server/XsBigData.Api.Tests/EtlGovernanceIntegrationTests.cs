using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// ETL 治理域端点集成(批次 F):镜像表由启动期 LegacyMirrorEnsure 建表,但其配置闸在
/// 测试容器默认关闭(镜像域属 migrator 联动),清单/汇总类用例留待镜像种子基建就绪;
/// 本类当前钉住匿名兜底 401 的授权语义。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class EtlGovernanceIntegrationTests(ServerFixture fixture)
{
    [Fact]
    public async Task 未授权访问_etl治理端点回401兜底()
    {
        var anon = fixture.NewSessionClient();
        var res = await anon.GetAsync("/api/etl-governance/sync-runs?page=1&pageSize=10");
        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, res.StatusCode);
    }
}
