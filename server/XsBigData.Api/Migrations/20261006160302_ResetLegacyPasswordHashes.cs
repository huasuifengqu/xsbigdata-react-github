using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class ResetLegacyPasswordHashes : Migration
    {
        /// <summary>
        /// Argon2id 哈希切换的存量重置(密码方案批次 1):本系统未进生产、无需要保护的存量口令,
        /// 全部非 Argon2id 哈希直接置空——口令自本迁移起一律失效,admin 由 DbSeeder 的
        /// H-7 分支在下一轮启动用 XsBigData:BootstrapAdminPassword 幂等补设,其余账号(均为
        /// 开发测试账号)由操作者按需重置/删除;不引入"统一重置为已知初始密码"的弱口令向量。
        /// 安全戳顺带轮换,吊销可能残留的旧会话。
        ///
        /// 跳过条件带 $argon2id$ 前缀:新库/重跑均为空操作,迁移天然幂等。
        /// 配套把 portal_users.password_hash 转为可空(与 users 表 null = 未设口令的口径对齐;
        /// 实体同步为 string?),否则置 NULL 违反原 NOT NULL 约束。
        /// 迁移先于种子执行,置空后的 admin 在种子阶段即被补设为 Argon2id 哈希。
        /// </summary>
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "password_hash",
                table: "portal_users",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text");

            // 安全戳新值与实体口径同形(Guid "N" 格式,32 位十六进制,见 AuthSession.NewStamp)
            migrationBuilder.Sql(
                "UPDATE users SET password_hash = NULL, security_stamp = replace(gen_random_uuid()::text, '-', '') " +
                "WHERE password_hash IS NOT NULL AND password_hash NOT LIKE '$argon2id$%';");
            migrationBuilder.Sql(
                "UPDATE portal_users SET password_hash = NULL, security_stamp = replace(gen_random_uuid()::text, '-', '') " +
                "WHERE password_hash IS NOT NULL AND password_hash NOT LIKE '$argon2id$%';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // 不可逆:置空的口令哈希无法恢复(旧格式串已丢弃),重置后的口令只能由用户重新
            // 设置,安全戳轮换同样撤不回——Down 刻意留空,不提供恢复旧存量口令的路径。
        }
    }
}
