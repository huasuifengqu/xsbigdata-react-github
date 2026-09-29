using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddPortalUserSecurityStamp : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "security_stamp",
                table: "portal_users",
                type: "text",
                nullable: false,
                defaultValue: "");

            // 存量门户账号回填随机戳;其旧 Cookie 无对应 claim,首次回查时统一失效
            migrationBuilder.Sql(
                "UPDATE portal_users SET security_stamp = replace(gen_random_uuid()::text, '-', '') WHERE security_stamp = '';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "security_stamp",
                table: "portal_users");
        }
    }
}
