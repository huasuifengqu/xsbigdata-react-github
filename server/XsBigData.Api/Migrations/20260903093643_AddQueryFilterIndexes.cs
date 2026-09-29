using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddQueryFilterIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "ix_census_variety_surveys_industry",
                table: "census_variety_surveys",
                column: "industry");

            migrationBuilder.CreateIndex(
                name: "ix_census_variety_surveys_year",
                table: "census_variety_surveys",
                column: "year");

            migrationBuilder.CreateIndex(
                name: "ix_census_industrial_areas_industry",
                table: "census_industrial_areas",
                column: "industry");

            migrationBuilder.CreateIndex(
                name: "ix_census_entities_entity_type",
                table: "census_entities",
                column: "entity_type");

            migrationBuilder.CreateIndex(
                name: "ix_census_entities_industry",
                table: "census_entities",
                column: "industry");

            migrationBuilder.CreateIndex(
                name: "ix_census_entities_state",
                table: "census_entities",
                column: "state");

            migrationBuilder.CreateIndex(
                name: "ix_census_annual_stats_industry",
                table: "census_annual_stats",
                column: "industry");

            migrationBuilder.CreateIndex(
                name: "ix_census_annual_stats_year",
                table: "census_annual_stats",
                column: "year");

            migrationBuilder.CreateIndex(
                name: "ix_audit_logs_event_type",
                table: "audit_logs",
                column: "event_type");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_census_variety_surveys_industry",
                table: "census_variety_surveys");

            migrationBuilder.DropIndex(
                name: "ix_census_variety_surveys_year",
                table: "census_variety_surveys");

            migrationBuilder.DropIndex(
                name: "ix_census_industrial_areas_industry",
                table: "census_industrial_areas");

            migrationBuilder.DropIndex(
                name: "ix_census_entities_entity_type",
                table: "census_entities");

            migrationBuilder.DropIndex(
                name: "ix_census_entities_industry",
                table: "census_entities");

            migrationBuilder.DropIndex(
                name: "ix_census_entities_state",
                table: "census_entities");

            migrationBuilder.DropIndex(
                name: "ix_census_annual_stats_industry",
                table: "census_annual_stats");

            migrationBuilder.DropIndex(
                name: "ix_census_annual_stats_year",
                table: "census_annual_stats");

            migrationBuilder.DropIndex(
                name: "ix_audit_logs_event_type",
                table: "audit_logs");
        }
    }
}
