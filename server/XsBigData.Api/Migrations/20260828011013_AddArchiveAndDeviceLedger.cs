using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace XsBigData.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddArchiveAndDeviceLedger : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "bases",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "text", nullable: false),
                    address = table.Column<string>(type: "text", nullable: true),
                    contact = table.Column<string>(type: "text", nullable: true),
                    phone = table.Column<string>(type: "text", nullable: true),
                    brief_intro = table.Column<string>(type: "text", nullable: true),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_bases", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "device_classes",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "text", nullable: false),
                    parent_id = table.Column<int>(type: "integer", nullable: true),
                    data_unit = table.Column<string>(type: "text", nullable: true),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_device_classes", x => x.id);
                    table.ForeignKey(
                        name: "fk_device_classes_device_classes_parent_id",
                        column: x => x.parent_id,
                        principalTable: "device_classes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "plots",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    base_id = table.Column<int>(type: "integer", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false),
                    usage = table.Column<string>(type: "text", nullable: true),
                    acreage = table.Column<double>(type: "double precision", nullable: true),
                    center_lng = table.Column<double>(type: "double precision", nullable: true),
                    center_lat = table.Column<double>(type: "double precision", nullable: true),
                    is_monitor = table.Column<bool>(type: "boolean", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_plots", x => x.id);
                    table.ForeignKey(
                        name: "fk_plots_bases_base_id",
                        column: x => x.base_id,
                        principalTable: "bases",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "device_models",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "text", nullable: false),
                    category = table.Column<int>(type: "integer", nullable: false),
                    class_id = table.Column<int>(type: "integer", nullable: true),
                    signal_type = table.Column<string>(type: "text", nullable: true),
                    formula = table.Column<string>(type: "text", nullable: true),
                    range_max = table.Column<double>(type: "double precision", nullable: true),
                    range_min = table.Column<double>(type: "double precision", nullable: true),
                    param_value = table.Column<double>(type: "double precision", nullable: true),
                    data_unit = table.Column<string>(type: "text", nullable: true),
                    supplier = table.Column<string>(type: "text", nullable: true),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_device_models", x => x.id);
                    table.ForeignKey(
                        name: "fk_device_models_device_classes_class_id",
                        column: x => x.class_id,
                        principalTable: "device_classes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "comm_devices",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false),
                    model_id = table.Column<int>(type: "integer", nullable: false),
                    serial_number = table.Column<string>(type: "text", nullable: true),
                    code_address = table.Column<string>(type: "text", nullable: true),
                    interval = table.Column<int>(type: "integer", nullable: true),
                    base_id = table.Column<int>(type: "integer", nullable: false),
                    comm_state = table.Column<int>(type: "integer", nullable: true),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_comm_devices", x => x.id);
                    table.ForeignKey(
                        name: "fk_comm_devices_bases_base_id",
                        column: x => x.base_id,
                        principalTable: "bases",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_comm_devices_device_models_model_id",
                        column: x => x.model_id,
                        principalTable: "device_models",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "dvrs",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "text", nullable: false),
                    model_id = table.Column<int>(type: "integer", nullable: false),
                    domain_ip = table.Column<string>(type: "text", nullable: true),
                    signal_type = table.Column<string>(type: "text", nullable: true),
                    username = table.Column<string>(type: "text", nullable: true),
                    password_enc = table.Column<string>(type: "text", nullable: true),
                    channel_count = table.Column<int>(type: "integer", nullable: true),
                    http_port = table.Column<int>(type: "integer", nullable: true),
                    https_port = table.Column<int>(type: "integer", nullable: true),
                    rtsp_port = table.Column<int>(type: "integer", nullable: true),
                    server_port = table.Column<int>(type: "integer", nullable: true),
                    plat_type = table.Column<string>(type: "text", nullable: true),
                    init_channel_no = table.Column<int>(type: "integer", nullable: true),
                    base_id = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_dvrs", x => x.id);
                    table.ForeignKey(
                        name: "fk_dvrs_bases_base_id",
                        column: x => x.base_id,
                        principalTable: "bases",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_dvrs_device_models_model_id",
                        column: x => x.model_id,
                        principalTable: "device_models",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "control_devices",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false),
                    model_id = table.Column<int>(type: "integer", nullable: false),
                    comm_device_id = table.Column<int>(type: "integer", nullable: true),
                    port_num = table.Column<int>(type: "integer", nullable: true),
                    travel_operation = table.Column<string>(type: "text", nullable: true),
                    travel_time = table.Column<int>(type: "integer", nullable: true),
                    trave_code = table.Column<string>(type: "text", nullable: true),
                    plot_id = table.Column<int>(type: "integer", nullable: true),
                    on_off = table.Column<bool>(type: "boolean", nullable: false),
                    online_state = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_control_devices", x => x.id);
                    table.ForeignKey(
                        name: "fk_control_devices_comm_devices_comm_device_id",
                        column: x => x.comm_device_id,
                        principalTable: "comm_devices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_control_devices_device_models_model_id",
                        column: x => x.model_id,
                        principalTable: "device_models",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_control_devices_plots_plot_id",
                        column: x => x.plot_id,
                        principalTable: "plots",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "sensors",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    code = table.Column<string>(type: "text", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false),
                    model_id = table.Column<int>(type: "integer", nullable: false),
                    comm_device_id = table.Column<int>(type: "integer", nullable: true),
                    port_num = table.Column<int>(type: "integer", nullable: true),
                    correct_value = table.Column<double>(type: "double precision", nullable: true),
                    plot_id = table.Column<int>(type: "integer", nullable: true),
                    up_limit = table.Column<double>(type: "double precision", nullable: true),
                    down_limit = table.Column<double>(type: "double precision", nullable: true),
                    online_state = table.Column<int>(type: "integer", nullable: false),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_sensors", x => x.id);
                    table.ForeignKey(
                        name: "fk_sensors_comm_devices_comm_device_id",
                        column: x => x.comm_device_id,
                        principalTable: "comm_devices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_sensors_device_models_model_id",
                        column: x => x.model_id,
                        principalTable: "device_models",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_sensors_plots_plot_id",
                        column: x => x.plot_id,
                        principalTable: "plots",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "cameras",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    name = table.Column<string>(type: "text", nullable: false),
                    model_id = table.Column<int>(type: "integer", nullable: false),
                    dvr_id = table.Column<int>(type: "integer", nullable: true),
                    channel_no = table.Column<int>(type: "integer", nullable: true),
                    video_url = table.Column<string>(type: "text", nullable: true),
                    plot_id = table.Column<int>(type: "integer", nullable: true),
                    device_number = table.Column<string>(type: "text", nullable: true),
                    state = table.Column<bool>(type: "boolean", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    memo = table.Column<string>(type: "text", nullable: true),
                    creator_id = table.Column<int>(type: "integer", nullable: true),
                    create_time = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_cameras", x => x.id);
                    table.ForeignKey(
                        name: "fk_cameras_device_models_model_id",
                        column: x => x.model_id,
                        principalTable: "device_models",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_cameras_dvrs_dvr_id",
                        column: x => x.dvr_id,
                        principalTable: "dvrs",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_cameras_plots_plot_id",
                        column: x => x.plot_id,
                        principalTable: "plots",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_cameras_dvr_id",
                table: "cameras",
                column: "dvr_id");

            migrationBuilder.CreateIndex(
                name: "ix_cameras_model_id",
                table: "cameras",
                column: "model_id");

            migrationBuilder.CreateIndex(
                name: "ix_cameras_plot_id",
                table: "cameras",
                column: "plot_id");

            migrationBuilder.CreateIndex(
                name: "ix_comm_devices_base_id",
                table: "comm_devices",
                column: "base_id");

            migrationBuilder.CreateIndex(
                name: "ix_comm_devices_code",
                table: "comm_devices",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_comm_devices_model_id",
                table: "comm_devices",
                column: "model_id");

            migrationBuilder.CreateIndex(
                name: "ix_control_devices_code",
                table: "control_devices",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_control_devices_comm_device_id",
                table: "control_devices",
                column: "comm_device_id");

            migrationBuilder.CreateIndex(
                name: "ix_control_devices_model_id",
                table: "control_devices",
                column: "model_id");

            migrationBuilder.CreateIndex(
                name: "ix_control_devices_plot_id",
                table: "control_devices",
                column: "plot_id");

            migrationBuilder.CreateIndex(
                name: "ix_device_classes_name",
                table: "device_classes",
                column: "name",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_device_classes_parent_id",
                table: "device_classes",
                column: "parent_id");

            migrationBuilder.CreateIndex(
                name: "ix_device_models_category",
                table: "device_models",
                column: "category");

            migrationBuilder.CreateIndex(
                name: "ix_device_models_class_id",
                table: "device_models",
                column: "class_id");

            migrationBuilder.CreateIndex(
                name: "ix_dvrs_base_id",
                table: "dvrs",
                column: "base_id");

            migrationBuilder.CreateIndex(
                name: "ix_dvrs_model_id",
                table: "dvrs",
                column: "model_id");

            migrationBuilder.CreateIndex(
                name: "ix_plots_base_id",
                table: "plots",
                column: "base_id");

            migrationBuilder.CreateIndex(
                name: "ix_sensors_code",
                table: "sensors",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_sensors_comm_device_id",
                table: "sensors",
                column: "comm_device_id");

            migrationBuilder.CreateIndex(
                name: "ix_sensors_model_id",
                table: "sensors",
                column: "model_id");

            migrationBuilder.CreateIndex(
                name: "ix_sensors_plot_id",
                table: "sensors",
                column: "plot_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "cameras");

            migrationBuilder.DropTable(
                name: "control_devices");

            migrationBuilder.DropTable(
                name: "sensors");

            migrationBuilder.DropTable(
                name: "dvrs");

            migrationBuilder.DropTable(
                name: "comm_devices");

            migrationBuilder.DropTable(
                name: "plots");

            migrationBuilder.DropTable(
                name: "device_models");

            migrationBuilder.DropTable(
                name: "bases");

            migrationBuilder.DropTable(
                name: "device_classes");
        }
    }
}
