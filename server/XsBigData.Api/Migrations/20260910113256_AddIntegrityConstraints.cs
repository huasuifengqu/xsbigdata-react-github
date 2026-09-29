using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddIntegrityConstraints : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // ===== 第一步:清理既有重复(审查 M-1/M-2 的修复前提),唯一索引才能建立 =====

            // 传感器流水:同 (sensor_id, recorded_at) 保留最小 id(审查 M-1:业务幂等键,
            // 此前采集重试/并发重放可插入不同 Id 的重复行,统计/曲线/告警会重复计数)
            migrationBuilder.Sql("""
                DELETE FROM sensor_readings a
                USING sensor_readings b
                WHERE a.sensor_id = b.sensor_id
                  AND a.recorded_at = b.recorded_at
                  AND a.id > b.id;
                """);

            // 门户申报:同 (publicity_id, user_id) 的在途/已通过重复保留最小 id(审查 M-2);
            // 验收记录(apply_id 唯一)先并入保留申报——保留申报已有验收时唯一约束会显式失败,
            // 该形态属病态数据,宁可阻断迁移人工处置也不静默丢验收
            migrationBuilder.Sql("""
                UPDATE portal_project_acceptances c
                SET apply_id = d.keep_id
                FROM (
                    SELECT a.id AS dup_id, m.keep_id
                    FROM portal_project_applies a
                    JOIN (
                        SELECT publicity_id, user_id, min(id) AS keep_id
                        FROM portal_project_applies
                        WHERE status IN (1, 2)
                        GROUP BY publicity_id, user_id
                        HAVING count(*) > 1
                    ) m ON a.publicity_id = m.publicity_id AND a.user_id = m.user_id AND a.id > m.keep_id
                ) d
                WHERE c.apply_id = d.dup_id;
                """);
            migrationBuilder.Sql("""
                DELETE FROM portal_project_applies a
                USING (
                    SELECT a2.id AS dup_id
                    FROM portal_project_applies a2
                    JOIN (
                        SELECT publicity_id, user_id, min(id) AS keep_id
                        FROM portal_project_applies
                        WHERE status IN (1, 2)
                        GROUP BY publicity_id, user_id
                        HAVING count(*) > 1
                    ) m ON a2.publicity_id = m.publicity_id AND a2.user_id = m.user_id AND a2.id > m.keep_id
                ) d
                WHERE a.id = d.dup_id;
                """);

            // 菜单:同 (parent_id, name) 保留最小 id,子节点与角色授权并入保留节点
            // (父引用为 Restrict、role_menus 主键含 menu_id,须先迁移引用再删;审查 L-10;
            // parent_id 可空,以 IS NOT DISTINCT FROM 匹配 NULL 根节点)
            migrationBuilder.Sql("""
                CREATE TEMP TABLE menu_dupes ON COMMIT DROP AS
                SELECT a.id AS dup_id, m.keep_id
                FROM menus a
                JOIN (
                    SELECT parent_id, name, min(id) AS keep_id
                    FROM menus
                    GROUP BY parent_id, name
                    HAVING count(*) > 1
                ) m ON a.parent_id IS NOT DISTINCT FROM m.parent_id AND a.name = m.name AND a.id > m.keep_id;

                INSERT INTO role_menus (role_id, menu_id)
                SELECT rm.role_id, d.keep_id
                FROM role_menus rm JOIN menu_dupes d ON rm.menu_id = d.dup_id
                ON CONFLICT DO NOTHING;
                DELETE FROM role_menus rm USING menu_dupes d WHERE rm.menu_id = d.dup_id;
                UPDATE menus c SET parent_id = d.keep_id FROM menu_dupes d WHERE c.parent_id = d.dup_id;
                DELETE FROM menus m USING menu_dupes d WHERE m.id = d.dup_id;
                """);

            // ===== 第二步:建立数据库层约束 =====

            // 审查 M-1:业务幂等唯一约束(分区父表;索引含分区键 recorded_at,满足 PG 分区唯一要求,
            // 自动级联到现有及未来全部分区;替换原非唯一索引)
            migrationBuilder.DropIndex(
                name: "ix_sensor_readings_sensor_id_recorded_at",
                table: "sensor_readings");
            migrationBuilder.Sql("""
                CREATE UNIQUE INDEX ix_sensor_readings_sensor_id_recorded_at
                    ON sensor_readings (sensor_id, recorded_at);
                """);

            // 审查 M-2:部分唯一索引,兜底申报查重 AnyAsync 的 TOCTOU 竞态
            migrationBuilder.Sql("""
                CREATE UNIQUE INDEX ix_portal_project_applies_publicity_id_user_id
                    ON portal_project_applies (publicity_id, user_id)
                    WHERE status IN (1, 2);
                """);

            // 审查 L-10:菜单自然键唯一。NULLS NOT DISTINCT 覆盖根节点(parent_id 为 NULL,
            // PG 默认 NULL 不相等、普通唯一索引拦不住重复根菜单);EF 模型仅能声明普通唯一,
            // 该属性无法进快照——后续 dotnet ef diff 会显示索引无差异,属预期
            migrationBuilder.DropIndex(name: "ix_menus_parent_id", table: "menus");
            migrationBuilder.Sql("""
                CREATE UNIQUE INDEX ix_menus_parent_id_name
                    ON menus (parent_id, name) NULLS NOT DISTINCT;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_sensor_readings_sensor_id_recorded_at",
                table: "sensor_readings");
            migrationBuilder.Sql("""
                CREATE INDEX ix_sensor_readings_sensor_id_recorded_at
                    ON sensor_readings (sensor_id, recorded_at);
                """);

            migrationBuilder.DropIndex(
                name: "ix_portal_project_applies_publicity_id_user_id",
                table: "portal_project_applies");

            migrationBuilder.DropIndex(name: "ix_menus_parent_id_name", table: "menus");
            migrationBuilder.CreateIndex(
                name: "ix_menus_parent_id",
                table: "menus",
                column: "parent_id");
        }
    }
}
