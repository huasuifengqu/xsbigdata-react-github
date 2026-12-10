using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AlertNotificationTasks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "alert_notification_tasks",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    event_id = table.Column<long>(type: "bigint", nullable: false),
                    event_occurred_at = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    channel = table.Column<string>(type: "text", nullable: false),
                    recipient = table.Column<string>(type: "text", nullable: false),
                    content = table.Column<string>(type: "text", nullable: false),
                    state = table.Column<int>(type: "integer", nullable: false),
                    attempts = table.Column<int>(type: "integer", nullable: false),
                    next_attempt_at = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    lease_until = table.Column<DateTime>(type: "timestamp without time zone", nullable: true),
                    lease_token = table.Column<string>(type: "text", nullable: true),
                    last_error = table.Column<string>(type: "text", nullable: true),
                    last_attempt_at = table.Column<DateTime>(type: "timestamp without time zone", nullable: true),
                    idempotency_key = table.Column<string>(type: "text", nullable: false),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    update_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_alert_notification_tasks", x => x.id);
                });

            migrationBuilder.CreateIndex(
                name: "ix_alert_notification_tasks_event_id_event_occurred_at",
                table: "alert_notification_tasks",
                columns: new[] { "event_id", "event_occurred_at" });

            migrationBuilder.CreateIndex(
                name: "ix_alert_notification_tasks_event_id_event_occurred_at_channel",
                table: "alert_notification_tasks",
                columns: new[] { "event_id", "event_occurred_at", "channel", "recipient" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_alert_notification_tasks_state_next_attempt_at",
                table: "alert_notification_tasks",
                columns: new[] { "state", "next_attempt_at" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "alert_notification_tasks");
        }
    }
}
