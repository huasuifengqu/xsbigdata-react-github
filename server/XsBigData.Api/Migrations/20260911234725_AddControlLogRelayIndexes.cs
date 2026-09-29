using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddControlLogRelayIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "ix_control_logs_dispatched_at",
                table: "control_logs",
                column: "dispatched_at");

            migrationBuilder.CreateIndex(
                name: "ix_control_logs_executed_at",
                table: "control_logs",
                column: "executed_at");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_control_logs_dispatched_at",
                table: "control_logs");

            migrationBuilder.DropIndex(
                name: "ix_control_logs_executed_at",
                table: "control_logs");
        }
    }
}
