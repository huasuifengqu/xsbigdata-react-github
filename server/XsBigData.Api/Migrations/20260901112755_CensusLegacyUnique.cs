using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class CensusLegacyUnique : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_census_variety_surveys_legacy_id",
                table: "census_variety_surveys");

            migrationBuilder.DropIndex(
                name: "ix_census_plant_items_legacy_id",
                table: "census_plant_items");

            migrationBuilder.DropIndex(
                name: "ix_census_plant_categories_legacy_id",
                table: "census_plant_categories");

            migrationBuilder.DropIndex(
                name: "ix_census_output_rankings_legacy_id",
                table: "census_output_rankings");

            migrationBuilder.DropIndex(
                name: "ix_census_land_proportions_legacy_id",
                table: "census_land_proportions");

            migrationBuilder.DropIndex(
                name: "ix_census_industrial_areas_legacy_id",
                table: "census_industrial_areas");

            migrationBuilder.DropIndex(
                name: "ix_census_geographies_legacy_id",
                table: "census_geographies");

            migrationBuilder.DropIndex(
                name: "ix_census_entities_legacy_id",
                table: "census_entities");

            migrationBuilder.DropIndex(
                name: "ix_census_annual_stats_legacy_id",
                table: "census_annual_stats");

            migrationBuilder.CreateIndex(
                name: "ix_census_variety_surveys_legacy_id",
                table: "census_variety_surveys",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_census_plant_items_legacy_id",
                table: "census_plant_items",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_census_plant_categories_legacy_id",
                table: "census_plant_categories",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_census_output_rankings_legacy_id",
                table: "census_output_rankings",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_census_land_proportions_legacy_id",
                table: "census_land_proportions",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_census_industrial_areas_legacy_id",
                table: "census_industrial_areas",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_census_geographies_legacy_id",
                table: "census_geographies",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_census_entities_legacy_id",
                table: "census_entities",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_census_annual_stats_legacy_id",
                table: "census_annual_stats",
                column: "legacy_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_census_variety_surveys_legacy_id",
                table: "census_variety_surveys");

            migrationBuilder.DropIndex(
                name: "ix_census_plant_items_legacy_id",
                table: "census_plant_items");

            migrationBuilder.DropIndex(
                name: "ix_census_plant_categories_legacy_id",
                table: "census_plant_categories");

            migrationBuilder.DropIndex(
                name: "ix_census_output_rankings_legacy_id",
                table: "census_output_rankings");

            migrationBuilder.DropIndex(
                name: "ix_census_land_proportions_legacy_id",
                table: "census_land_proportions");

            migrationBuilder.DropIndex(
                name: "ix_census_industrial_areas_legacy_id",
                table: "census_industrial_areas");

            migrationBuilder.DropIndex(
                name: "ix_census_geographies_legacy_id",
                table: "census_geographies");

            migrationBuilder.DropIndex(
                name: "ix_census_entities_legacy_id",
                table: "census_entities");

            migrationBuilder.DropIndex(
                name: "ix_census_annual_stats_legacy_id",
                table: "census_annual_stats");

            migrationBuilder.CreateIndex(
                name: "ix_census_variety_surveys_legacy_id",
                table: "census_variety_surveys",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_plant_items_legacy_id",
                table: "census_plant_items",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_plant_categories_legacy_id",
                table: "census_plant_categories",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_output_rankings_legacy_id",
                table: "census_output_rankings",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_land_proportions_legacy_id",
                table: "census_land_proportions",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_industrial_areas_legacy_id",
                table: "census_industrial_areas",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_geographies_legacy_id",
                table: "census_geographies",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_entities_legacy_id",
                table: "census_entities",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_annual_stats_legacy_id",
                table: "census_annual_stats",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");
        }
    }
}
