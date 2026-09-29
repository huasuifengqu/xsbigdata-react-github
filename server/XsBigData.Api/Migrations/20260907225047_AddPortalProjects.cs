using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddPortalProjects : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "portal_messages",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    user_id = table.Column<int>(type: "integer", nullable: false),
                    sender = table.Column<int>(type: "integer", nullable: false),
                    sender_name = table.Column<string>(type: "text", nullable: true),
                    content = table.Column<string>(type: "text", nullable: false),
                    read_by_user = table.Column<bool>(type: "boolean", nullable: false),
                    read_by_staff = table.Column<bool>(type: "boolean", nullable: false),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_portal_messages", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "portal_project_publicities",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    title = table.Column<string>(type: "text", nullable: false),
                    author = table.Column<string>(type: "text", nullable: true),
                    digest = table.Column<string>(type: "text", nullable: true),
                    content_html = table.Column<string>(type: "text", nullable: false),
                    cover_image = table.Column<string>(type: "text", nullable: true),
                    source_url = table.Column<string>(type: "text", nullable: true),
                    active = table.Column<bool>(type: "boolean", nullable: false),
                    start_date = table.Column<DateTime>(type: "timestamp without time zone", nullable: true),
                    end_date = table.Column<DateTime>(type: "timestamp without time zone", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    update_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_portal_project_publicities", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "portal_project_applies",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    publicity_id = table.Column<int>(type: "integer", nullable: false),
                    user_id = table.Column<int>(type: "integer", nullable: false),
                    title = table.Column<string>(type: "text", nullable: false),
                    digest = table.Column<string>(type: "text", nullable: true),
                    attachments = table.Column<string>(type: "text", nullable: true),
                    status = table.Column<int>(type: "integer", nullable: false),
                    reject_reason = table.Column<string>(type: "text", nullable: true),
                    reviewed_by_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    update_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_portal_project_applies", x => x.id);
                    table.ForeignKey(
                        name: "fk_portal_project_applies_portal_project_publicities_publicity",
                        column: x => x.publicity_id,
                        principalTable: "portal_project_publicities",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_portal_project_applies_portal_users_user_id",
                        column: x => x.user_id,
                        principalTable: "portal_users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "portal_project_acceptances",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    apply_id = table.Column<int>(type: "integer", nullable: false),
                    user_id = table.Column<int>(type: "integer", nullable: false),
                    digest = table.Column<string>(type: "text", nullable: false),
                    passed = table.Column<bool>(type: "boolean", nullable: false),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    legacy_id = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_portal_project_acceptances", x => x.id);
                    table.ForeignKey(
                        name: "fk_portal_project_acceptances_portal_project_applies_apply_id",
                        column: x => x.apply_id,
                        principalTable: "portal_project_applies",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_portal_messages_create_time",
                table: "portal_messages",
                column: "create_time",
                filter: "read_by_staff = false AND sender = 0");

            migrationBuilder.CreateIndex(
                name: "ix_portal_messages_legacy_id",
                table: "portal_messages",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_portal_messages_user_id_create_time",
                table: "portal_messages",
                columns: new[] { "user_id", "create_time" });

            migrationBuilder.CreateIndex(
                name: "ix_portal_project_acceptances_apply_id",
                table: "portal_project_acceptances",
                column: "apply_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_portal_project_acceptances_legacy_id",
                table: "portal_project_acceptances",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_portal_project_acceptances_user_id",
                table: "portal_project_acceptances",
                column: "user_id");

            migrationBuilder.CreateIndex(
                name: "ix_portal_project_applies_legacy_id",
                table: "portal_project_applies",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_portal_project_applies_publicity_id",
                table: "portal_project_applies",
                column: "publicity_id");

            migrationBuilder.CreateIndex(
                name: "ix_portal_project_applies_status_create_time",
                table: "portal_project_applies",
                columns: new[] { "status", "create_time" },
                descending: new[] { false, true });

            migrationBuilder.CreateIndex(
                name: "ix_portal_project_applies_user_id",
                table: "portal_project_applies",
                column: "user_id");

            migrationBuilder.CreateIndex(
                name: "ix_portal_project_publicities_active",
                table: "portal_project_publicities",
                column: "active");

            migrationBuilder.CreateIndex(
                name: "ix_portal_project_publicities_legacy_id",
                table: "portal_project_publicities",
                column: "legacy_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "portal_messages");

            migrationBuilder.DropTable(
                name: "portal_project_acceptances");

            migrationBuilder.DropTable(
                name: "portal_project_applies");

            migrationBuilder.DropTable(
                name: "portal_project_publicities");
        }
    }
}
