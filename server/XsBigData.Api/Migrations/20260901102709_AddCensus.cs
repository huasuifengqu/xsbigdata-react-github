using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddCensus : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "census_geographies",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    parent_id = table.Column<int>(type: "integer", nullable: true),
                    name = table.Column<string>(type: "text", nullable: false),
                    area = table.Column<long>(type: "bigint", nullable: false),
                    content = table.Column<string>(type: "text", nullable: true),
                    image_id = table.Column<string>(type: "text", nullable: true),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_census_geographies", x => x.id);
                    table.ForeignKey(
                        name: "fk_census_geographies_census_geographies_parent_id",
                        column: x => x.parent_id,
                        principalTable: "census_geographies",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "census_land_proportions",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    town_name = table.Column<string>(type: "text", nullable: false),
                    area = table.Column<long>(type: "bigint", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_census_land_proportions", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "census_output_rankings",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    industry = table.Column<string>(type: "text", nullable: false),
                    output_value = table.Column<long>(type: "bigint", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_census_output_rankings", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "census_plant_categories",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    parent_id = table.Column<int>(type: "integer", nullable: true),
                    name = table.Column<string>(type: "text", nullable: false),
                    is_leaf = table.Column<bool>(type: "boolean", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_census_plant_categories", x => x.id);
                    table.ForeignKey(
                        name: "fk_census_plant_categories_census_plant_categories_parent_id",
                        column: x => x.parent_id,
                        principalTable: "census_plant_categories",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "census_annual_stats",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    geography_id = table.Column<int>(type: "integer", nullable: true),
                    industry = table.Column<string>(type: "text", nullable: false),
                    year = table.Column<int>(type: "integer", nullable: false),
                    output_value = table.Column<long>(type: "bigint", nullable: false),
                    yield = table.Column<long>(type: "bigint", nullable: false),
                    area = table.Column<long>(type: "bigint", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_census_annual_stats", x => x.id);
                    table.ForeignKey(
                        name: "fk_census_annual_stats_census_geographies_geography_id",
                        column: x => x.geography_id,
                        principalTable: "census_geographies",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "census_entities",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "text", nullable: false),
                    geography_id = table.Column<int>(type: "integer", nullable: true),
                    industry = table.Column<string>(type: "text", nullable: true),
                    entity_type = table.Column<string>(type: "text", nullable: true),
                    varieties = table.Column<string>(type: "text", nullable: true),
                    area = table.Column<long>(type: "bigint", nullable: true),
                    legal_person = table.Column<string>(type: "text", nullable: true),
                    address = table.Column<string>(type: "text", nullable: true),
                    lat = table.Column<string>(type: "text", nullable: true),
                    lon = table.Column<string>(type: "text", nullable: true),
                    brand = table.Column<string>(type: "text", nullable: true),
                    authentication = table.Column<string>(type: "text", nullable: true),
                    level = table.Column<string>(type: "text", nullable: true),
                    farm_code = table.Column<string>(type: "text", nullable: true),
                    awarding_bodies = table.Column<string>(type: "text", nullable: true),
                    show_time = table.Column<string>(type: "text", nullable: true),
                    content = table.Column<string>(type: "text", nullable: true),
                    images = table.Column<string>(type: "text", nullable: true),
                    seed_yield_total = table.Column<long>(type: "bigint", nullable: true),
                    product_yield_total = table.Column<long>(type: "bigint", nullable: true),
                    seed_sale_num_total = table.Column<long>(type: "bigint", nullable: true),
                    product_sale_num_total = table.Column<long>(type: "bigint", nullable: true),
                    seed_sale_money_total = table.Column<long>(type: "bigint", nullable: true),
                    product_sale_money_total = table.Column<long>(type: "bigint", nullable: true),
                    seed_yield_unit = table.Column<string>(type: "text", nullable: true),
                    product_yield_unit = table.Column<string>(type: "text", nullable: true),
                    seed_sale_num_unit = table.Column<string>(type: "text", nullable: true),
                    product_sale_num_unit = table.Column<string>(type: "text", nullable: true),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_census_entities", x => x.id);
                    table.ForeignKey(
                        name: "fk_census_entities_census_geographies_geography_id",
                        column: x => x.geography_id,
                        principalTable: "census_geographies",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "census_industrial_areas",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    geography_id = table.Column<int>(type: "integer", nullable: true),
                    industry = table.Column<string>(type: "text", nullable: false),
                    area = table.Column<long>(type: "bigint", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_census_industrial_areas", x => x.id);
                    table.ForeignKey(
                        name: "fk_census_industrial_areas_census_geographies_geography_id",
                        column: x => x.geography_id,
                        principalTable: "census_geographies",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "census_plant_items",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "text", nullable: false),
                    image = table.Column<string>(type: "text", nullable: true),
                    category_id = table.Column<int>(type: "integer", nullable: true),
                    year = table.Column<int>(type: "integer", nullable: true),
                    output_value = table.Column<long>(type: "bigint", nullable: true),
                    yield = table.Column<long>(type: "bigint", nullable: true),
                    unit_value = table.Column<string>(type: "text", nullable: true),
                    unit_yield = table.Column<string>(type: "text", nullable: true),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_census_plant_items", x => x.id);
                    table.ForeignKey(
                        name: "fk_census_plant_items_census_plant_categories_category_id",
                        column: x => x.category_id,
                        principalTable: "census_plant_categories",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "census_variety_surveys",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    geography_id = table.Column<int>(type: "integer", nullable: true),
                    plant_item_id = table.Column<int>(type: "integer", nullable: true),
                    industry = table.Column<string>(type: "text", nullable: false),
                    year = table.Column<int>(type: "integer", nullable: false),
                    output_value = table.Column<long>(type: "bigint", nullable: false),
                    yield = table.Column<long>(type: "bigint", nullable: false),
                    area = table.Column<long>(type: "bigint", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_census_variety_surveys", x => x.id);
                    table.ForeignKey(
                        name: "fk_census_variety_surveys_census_geographies_geography_id",
                        column: x => x.geography_id,
                        principalTable: "census_geographies",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_census_variety_surveys_census_plant_items_plant_item_id",
                        column: x => x.plant_item_id,
                        principalTable: "census_plant_items",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_census_annual_stats_geography_id",
                table: "census_annual_stats",
                column: "geography_id");

            migrationBuilder.CreateIndex(
                name: "ix_census_annual_stats_legacy_id",
                table: "census_annual_stats",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_entities_geography_id",
                table: "census_entities",
                column: "geography_id");

            migrationBuilder.CreateIndex(
                name: "ix_census_entities_legacy_id",
                table: "census_entities",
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
                name: "ix_census_geographies_parent_id",
                table: "census_geographies",
                column: "parent_id");

            migrationBuilder.CreateIndex(
                name: "ix_census_industrial_areas_geography_id",
                table: "census_industrial_areas",
                column: "geography_id");

            migrationBuilder.CreateIndex(
                name: "ix_census_industrial_areas_legacy_id",
                table: "census_industrial_areas",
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
                name: "ix_census_output_rankings_legacy_id",
                table: "census_output_rankings",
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
                name: "ix_census_plant_categories_parent_id",
                table: "census_plant_categories",
                column: "parent_id");

            migrationBuilder.CreateIndex(
                name: "ix_census_plant_items_category_id",
                table: "census_plant_items",
                column: "category_id");

            migrationBuilder.CreateIndex(
                name: "ix_census_plant_items_legacy_id",
                table: "census_plant_items",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_variety_surveys_geography_id",
                table: "census_variety_surveys",
                column: "geography_id");

            migrationBuilder.CreateIndex(
                name: "ix_census_variety_surveys_legacy_id",
                table: "census_variety_surveys",
                column: "legacy_id",
                unique: true,
                filter: "legacy_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_census_variety_surveys_plant_item_id",
                table: "census_variety_surveys",
                column: "plant_item_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "census_annual_stats");

            migrationBuilder.DropTable(
                name: "census_entities");

            migrationBuilder.DropTable(
                name: "census_industrial_areas");

            migrationBuilder.DropTable(
                name: "census_land_proportions");

            migrationBuilder.DropTable(
                name: "census_output_rankings");

            migrationBuilder.DropTable(
                name: "census_variety_surveys");

            migrationBuilder.DropTable(
                name: "census_geographies");

            migrationBuilder.DropTable(
                name: "census_plant_items");

            migrationBuilder.DropTable(
                name: "census_plant_categories");
        }
    }
}
