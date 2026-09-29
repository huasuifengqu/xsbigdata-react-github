using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddAlertEventOccurredAtIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 审查 XS-PERF-02:既有默认名(带 is_read 过滤)的部分索引改名为 _unread,
            // 让默认名让位给新建的无过滤全量索引(默认列表排序/计数走它)
            migrationBuilder.RenameIndex(
                name: "ix_alert_events_occurred_at",
                table: "alert_events",
                newName: "ix_alert_events_occurred_at_unread");

            migrationBuilder.CreateIndex(
                name: "ix_alert_events_occurred_at",
                table: "alert_events",
                column: "occurred_at");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_alert_events_occurred_at",
                table: "alert_events");

            migrationBuilder.RenameIndex(
                name: "ix_alert_events_occurred_at_unread",
                table: "alert_events",
                newName: "ix_alert_events_occurred_at");
        }
    }
}
