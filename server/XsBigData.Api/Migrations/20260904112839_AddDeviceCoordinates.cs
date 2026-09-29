using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDeviceCoordinates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(
                name: "latitude",
                table: "control_devices",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "longitude",
                table: "control_devices",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "latitude",
                table: "comm_devices",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "longitude",
                table: "comm_devices",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "latitude",
                table: "cameras",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "longitude",
                table: "cameras",
                type: "double precision",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "latitude",
                table: "control_devices");

            migrationBuilder.DropColumn(
                name: "longitude",
                table: "control_devices");

            migrationBuilder.DropColumn(
                name: "latitude",
                table: "comm_devices");

            migrationBuilder.DropColumn(
                name: "longitude",
                table: "comm_devices");

            migrationBuilder.DropColumn(
                name: "latitude",
                table: "cameras");

            migrationBuilder.DropColumn(
                name: "longitude",
                table: "cameras");
        }
    }
}
