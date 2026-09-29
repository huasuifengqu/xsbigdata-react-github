using Microsoft.EntityFrameworkCore;
using Xunit;
using XsBigData.Api.Features.Portal;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Tests;

/// <summary>
/// 门户留言线程聚合的 SQL 翻译回归:GroupBy 摘要 + unreadOnly 过滤 + Take 上限
/// 必须整体下推 SQL——任一环节退化为客户端求值,端点会在运行期抛翻译异常,
/// 或未读过滤/截取顺序错位(先 Take 后过滤会把更早的未读线程截丢)。
/// </summary>
public sealed class PortalMessageThreadQueryTests
{
    private static XsBigDataDbContext CreateContext() =>
        new(new DbContextOptionsBuilder<XsBigDataDbContext>()
            // 连接串仅用于取模型生成 SQL,ToQueryString 不建立连接
            .UseNpgsql("Host=localhost;Database=xsbigdata_sql_translate_check")
            .Options);

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void ThreadSummaries_TranslatesToSingleSqlWithBoundedOutput(bool unreadOnly)
    {
        using var db = CreateContext();
        // 翻译失败(如 GroupBy 上的聚合谓词/参数化构造投影)会在此抛 InvalidOperationException
        var sql = PortalAdminMessageEndpoints.ThreadSummaries(db, unreadOnly).ToQueryString();

        Assert.Contains("LIMIT", sql.ToUpperInvariant());
        // 截取上限与实现口径一致(runaway 防线生效;EF 将 Take 参数化为 @p)
        Assert.Contains("@p='200'", sql);
    }
}
