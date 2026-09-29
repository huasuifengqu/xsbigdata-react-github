using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddAlertEventRead : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "is_read",
                table: "alert_events",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "read_at",
                table: "alert_events",
                type: "timestamp without time zone",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "is_read",
                table: "alert_events");

            migrationBuilder.DropColumn(
                name: "read_at",
                table: "alert_events");
        }
    }
}
