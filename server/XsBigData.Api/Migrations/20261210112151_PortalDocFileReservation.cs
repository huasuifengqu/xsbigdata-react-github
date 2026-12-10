using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class PortalDocFileReservation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 存量记录及仍由旧版本写入的附件都按完成登记。新上传始终显式写入预留状态。
            migrationBuilder.AddColumn<int>(
                name: "state",
                table: "portal_doc_files",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<string>(
                name: "temp_path",
                table: "portal_doc_files",
                type: "text",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_portal_doc_files_owner_user_id_state",
                table: "portal_doc_files",
                columns: new[] { "owner_user_id", "state" });

            migrationBuilder.CreateIndex(
                name: "ix_portal_doc_files_state",
                table: "portal_doc_files",
                column: "state");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_portal_doc_files_owner_user_id_state",
                table: "portal_doc_files");

            migrationBuilder.DropIndex(
                name: "ix_portal_doc_files_state",
                table: "portal_doc_files");

            migrationBuilder.DropColumn(
                name: "state",
                table: "portal_doc_files");

            migrationBuilder.DropColumn(
                name: "temp_path",
                table: "portal_doc_files");
        }
    }
}
