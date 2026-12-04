using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class ValveCommandStates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "dispatch_hold_reason",
                table: "control_logs",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "dispatching_at",
                table: "control_logs",
                type: "timestamp without time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "reconcile_basis",
                table: "control_logs",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "reconciled_at",
                table: "control_logs",
                type: "timestamp without time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "reconciled_by",
                table: "control_logs",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "supersede_reason",
                table: "control_logs",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "superseded_at",
                table: "control_logs",
                type: "timestamp without time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "superseded_by",
                table: "control_logs",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "dispatch_state",
                table: "control_logs",
                type: "text",
                nullable: false,
                computedColumnSql: "CASE\n    WHEN executed_at IS NOT NULL THEN 'closed'\n    WHEN superseded_at IS NOT NULL THEN 'superseded'\n    WHEN dispatch_hold_reason IS NOT NULL THEN 'unverified'\n    WHEN dispatched_at IS NOT NULL THEN 'dispatched'\n    WHEN dispatching_at IS NOT NULL THEN 'dispatching'\n    ELSE 'pending'\nEND",
                stored: true);

            // S4-01 升级数据处理(必须在建唯一活动命令索引之前完成):
            // 1) 升级前所有未完结命令一律转“待核对”——旧写入方无法自证老库是否接单,
            //    宁可让操作员逐台裁定,也不要让它们静默长期占用设备。
            migrationBuilder.Sql("""
                UPDATE control_logs
                SET dispatch_hold_reason = CASE
                        WHEN dispatched_at IS NOT NULL THEN '升级前已派发未回执，需核对老库执行结果'
                        ELSE '升级前受理未完成派发，需核对老库是否接单'
                    END
                WHERE executed_at IS NULL
                  AND dispatch_hold_reason IS NULL
                  AND create_time < now() - interval '10 minutes';
                """);

            // 2) 同设备存在多条在途命令时保留最新一条,其余逐条置“已作废”,并记录保留者与依据,
            //    逐设备处置结果可在页面命令历史中查询(superseded_by / supersede_reason)。
            migrationBuilder.Sql("""
                WITH ranked AS (
                    SELECT id,
                           first_value(id) OVER (PARTITION BY device_id ORDER BY id DESC) AS keep_id,
                           row_number() OVER (PARTITION BY device_id ORDER BY id DESC) AS rn
                    FROM control_logs
                    WHERE executed_at IS NULL
                      AND superseded_at IS NULL
                )
                UPDATE control_logs l
                SET superseded_at = now(),
                    superseded_by = r.keep_id,
                    supersede_reason = '升级期同设备多条在途命令，保留最新命令 ' || r.keep_id || '，其余逐条作废待核对'
                FROM ranked r
                WHERE l.id = r.id
                  AND r.rn > 1;
                """);

            migrationBuilder.CreateIndex(
                name: "ux_control_logs_device_active",
                table: "control_logs",
                column: "device_id",
                unique: true,
                filter: "dispatch_state IN ('pending', 'dispatching', 'dispatched', 'unverified')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ux_control_logs_device_active",
                table: "control_logs");

            migrationBuilder.DropColumn(
                name: "dispatch_state",
                table: "control_logs");

            migrationBuilder.DropColumn(
                name: "dispatch_hold_reason",
                table: "control_logs");

            migrationBuilder.DropColumn(
                name: "dispatching_at",
                table: "control_logs");

            migrationBuilder.DropColumn(
                name: "reconcile_basis",
                table: "control_logs");

            migrationBuilder.DropColumn(
                name: "reconciled_at",
                table: "control_logs");

            migrationBuilder.DropColumn(
                name: "reconciled_by",
                table: "control_logs");

            migrationBuilder.DropColumn(
                name: "supersede_reason",
                table: "control_logs");

            migrationBuilder.DropColumn(
                name: "superseded_at",
                table: "control_logs");

            migrationBuilder.DropColumn(
                name: "superseded_by",
                table: "control_logs");
        }
    }
}
