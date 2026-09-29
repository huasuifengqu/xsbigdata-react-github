using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddAlertEventUnreadPartialIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "ix_alert_events_occurred_at",
                table: "alert_events",
                column: "occurred_at",
                filter: "is_read = false");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_alert_events_occurred_at",
                table: "alert_events");
        }
    }
}
