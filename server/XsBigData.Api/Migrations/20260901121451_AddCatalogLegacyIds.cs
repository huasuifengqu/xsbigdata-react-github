using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddCatalogLegacyIds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "legacy_id",
                table: "sensors",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "legacy_id",
                table: "plots",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "legacy_id",
                table: "dvrs",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "legacy_id",
                table: "device_models",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "legacy_id",
                table: "device_classes",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "legacy_id",
                table: "control_devices",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "legacy_id",
                table: "comm_devices",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "legacy_id",
                table: "cameras",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "legacy_id",
                table: "bases",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_sensors_legacy_id",
                table: "sensors",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_plots_legacy_id",
                table: "plots",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_dvrs_legacy_id",
                table: "dvrs",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_device_models_legacy_id",
                table: "device_models",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_device_classes_legacy_id",
                table: "device_classes",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_control_devices_legacy_id",
                table: "control_devices",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_comm_devices_legacy_id",
                table: "comm_devices",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_cameras_legacy_id",
                table: "cameras",
                column: "legacy_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_bases_legacy_id",
                table: "bases",
                column: "legacy_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_sensors_legacy_id",
                table: "sensors");

            migrationBuilder.DropIndex(
                name: "ix_plots_legacy_id",
                table: "plots");

            migrationBuilder.DropIndex(
                name: "ix_dvrs_legacy_id",
                table: "dvrs");

            migrationBuilder.DropIndex(
                name: "ix_device_models_legacy_id",
                table: "device_models");

            migrationBuilder.DropIndex(
                name: "ix_device_classes_legacy_id",
                table: "device_classes");

            migrationBuilder.DropIndex(
                name: "ix_control_devices_legacy_id",
                table: "control_devices");

            migrationBuilder.DropIndex(
                name: "ix_comm_devices_legacy_id",
                table: "comm_devices");

            migrationBuilder.DropIndex(
                name: "ix_cameras_legacy_id",
                table: "cameras");

            migrationBuilder.DropIndex(
                name: "ix_bases_legacy_id",
                table: "bases");

            migrationBuilder.DropColumn(
                name: "legacy_id",
                table: "sensors");

            migrationBuilder.DropColumn(
                name: "legacy_id",
                table: "plots");

            migrationBuilder.DropColumn(
                name: "legacy_id",
                table: "dvrs");

            migrationBuilder.DropColumn(
                name: "legacy_id",
                table: "device_models");

            migrationBuilder.DropColumn(
                name: "legacy_id",
                table: "device_classes");

            migrationBuilder.DropColumn(
                name: "legacy_id",
                table: "control_devices");

            migrationBuilder.DropColumn(
                name: "legacy_id",
                table: "comm_devices");

            migrationBuilder.DropColumn(
                name: "legacy_id",
                table: "cameras");

            migrationBuilder.DropColumn(
                name: "legacy_id",
                table: "bases");
        }
    }
}
