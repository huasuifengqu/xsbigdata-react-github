using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Migrations;

[DbContext(typeof(XsBigDataDbContext))]
[Migration("20261208090000_AltchaConsumptions")]
public sealed class AltchaConsumptions : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            CREATE TABLE auth_altcha_consumptions (
                challenge_signature text PRIMARY KEY,
                expires_at timestamptz NOT NULL
            );
            CREATE INDEX ix_auth_altcha_consumptions_expires_at ON auth_altcha_consumptions (expires_at);
            """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE auth_altcha_consumptions;");
}
