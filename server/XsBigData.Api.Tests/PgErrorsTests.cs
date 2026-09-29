using Microsoft.EntityFrameworkCore;
using Npgsql;
using XsBigData.Api.Infrastructure;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>PostgreSQL SqlState 判定(L-6):按异常类型与错误码分类,替代字符串匹配。</summary>
public class PgErrorsTests
{
    private static DbUpdateException Wrap(PostgresException inner) => new("update failed", inner);

    private static PostgresException Pg(string sqlState) => new("错误信息", "ERROR", "XX000", sqlState);

    [Fact]
    public void 唯一键冲突23505判真()
    {
        Assert.True(PgErrors.IsUniqueViolation(Wrap(Pg(PostgresErrorCodes.UniqueViolation))));
    }

    [Fact]
    public void 检查违反23514判真()
    {
        Assert.True(PgErrors.IsCheckViolation(Wrap(Pg(PostgresErrorCodes.CheckViolation))));
    }

    [Fact]
    public void 其他错误码两类均判假()
    {
        var foreignKey = Wrap(Pg(PostgresErrorCodes.ForeignKeyViolation));
        Assert.False(PgErrors.IsUniqueViolation(foreignKey));
        Assert.False(PgErrors.IsCheckViolation(foreignKey));
    }

    [Fact]
    public void 非Postgres内因异常判假()
    {
        var plain = new DbUpdateException("update failed", new InvalidOperationException("boom"));
        Assert.False(PgErrors.IsUniqueViolation(plain));
        Assert.False(PgErrors.IsCheckViolation(plain));
    }

    [Fact]
    public void 无内因异常判假()
    {
        var bare = new DbUpdateException("update failed");
        Assert.False(PgErrors.IsUniqueViolation(bare));
        Assert.False(PgErrors.IsCheckViolation(bare));
    }
}
