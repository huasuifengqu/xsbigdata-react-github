using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddControlLogRelayId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "legacy_log_id",
                table: "control_logs",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_control_logs_device_id_create_time",
                table: "control_logs",
                columns: new[] { "device_id", "create_time" },
                descending: new[] { false, true });

            migrationBuilder.CreateIndex(
                name: "ix_control_logs_legacy_log_id",
                table: "control_logs",
                column: "legacy_log_id",
                unique: true,
                filter: "legacy_log_id IS NOT NULL");

            migrationBuilder.AddForeignKey(
                name: "fk_control_logs_control_devices_device_id",
                table: "control_logs",
                column: "device_id",
                principalTable: "control_devices",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_control_logs_control_devices_device_id",
                table: "control_logs");

            migrationBuilder.DropIndex(
                name: "ix_control_logs_device_id_create_time",
                table: "control_logs");

            migrationBuilder.DropIndex(
                name: "ix_control_logs_legacy_log_id",
                table: "control_logs");

            migrationBuilder.DropColumn(
                name: "legacy_log_id",
                table: "control_logs");
        }
    }
}
