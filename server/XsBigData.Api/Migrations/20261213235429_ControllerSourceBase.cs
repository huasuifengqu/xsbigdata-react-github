using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class ControllerSourceBase : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "source_base_id",
                table: "control_devices",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_control_devices_source_base_id",
                table: "control_devices",
                column: "source_base_id");

            migrationBuilder.AddForeignKey(
                name: "fk_control_devices_bases_source_base_id",
                table: "control_devices",
                column: "source_base_id",
                principalTable: "bases",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_control_devices_bases_source_base_id",
                table: "control_devices");

            migrationBuilder.DropIndex(
                name: "ix_control_devices_source_base_id",
                table: "control_devices");

            migrationBuilder.DropColumn(
                name: "source_base_id",
                table: "control_devices");
        }
    }
}
