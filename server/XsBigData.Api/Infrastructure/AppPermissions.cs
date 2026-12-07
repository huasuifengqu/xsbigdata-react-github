namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 权限码注册表(全系统唯一事实源)。
/// 码为"模块:动作"全局唯一短串,与菜单种子 F 型菜单的 Perms 一致;
/// 启动时按此批量生成同名授权策略。
/// </summary>
public static class AppPermissions
{
    /// <summary>权限码 claim 类型(授权策略按此断言)。</summary>
    public const string ClaimType = "xs:perm";

    /// <summary>登录名 claim 类型(越权判定需据其识别内置超管)。</summary>
    public const string UsernameClaimType = "xs:username";

    public const string UserList = "user:list";
    public const string UserAdd = "user:add";
    public const string UserEdit = "user:edit";
    public const string UserDelete = "user:delete";
    public const string UserResetPwd = "user:resetPwd";
    public const string UserAssignRole = "user:assignRole";

    public const string RoleList = "role:list";
    public const string RoleAdd = "role:add";
    public const string RoleEdit = "role:edit";
    public const string RoleDelete = "role:delete";
    public const string RoleAuth = "role:auth";

    public const string AuditList = "audit:list";

    public const string SystemSettingManage = "systemSetting:manage";

    public const string BaseList = "base:list";
    public const string BaseAdd = "base:add";
    public const string BaseEdit = "base:edit";
    public const string BaseDelete = "base:delete";

    public const string PlotList = "plot:list";
    public const string PlotAdd = "plot:add";
    public const string PlotEdit = "plot:edit";
    public const string PlotDelete = "plot:delete";

    public const string DeviceClassList = "deviceClass:list";
    public const string DeviceClassAdd = "deviceClass:add";
    public const string DeviceClassEdit = "deviceClass:edit";
    public const string DeviceClassDelete = "deviceClass:delete";

    public const string DeviceModelList = "deviceModel:list";
    public const string DeviceModelAdd = "deviceModel:add";
    public const string DeviceModelEdit = "deviceModel:edit";
    public const string DeviceModelDelete = "deviceModel:delete";

    public const string SensorList = "sensor:list";
    public const string SensorAdd = "sensor:add";
    public const string SensorEdit = "sensor:edit";
    public const string SensorDelete = "sensor:delete";
    public const string SensorEnable = "sensor:enable";
    public const string SensorDisable = "sensor:disable";

    public const string SensorReadingList = "sensorReading:list";
    public const string SensorReadingAdd = "sensorReading:add";

    public const string ControllerList = "controller:list";
    public const string ControllerAdd = "controller:add";
    public const string ControllerEdit = "controller:edit";
    public const string ControllerDelete = "controller:delete";
    public const string ControllerEnable = "controller:enable";
    public const string ControllerDisable = "controller:disable";
    public const string ControllerControl = "controller:control";

    public const string CommList = "comm:list";
    public const string CommAdd = "comm:add";
    public const string CommEdit = "comm:edit";
    public const string CommDelete = "comm:delete";
    public const string CommEnable = "comm:enable";
    public const string CommDisable = "comm:disable";

    public const string DvrList = "dvr:list";
    public const string DvrAdd = "dvr:add";
    public const string DvrEdit = "dvr:edit";
    public const string DvrDelete = "dvr:delete";
    public const string DvrEnable = "dvr:enable";
    public const string DvrDisable = "dvr:disable";

    public const string CameraList = "camera:list";
    public const string CameraAdd = "camera:add";
    public const string CameraEdit = "camera:edit";
    public const string CameraDelete = "camera:delete";
    public const string CameraEnable = "camera:enable";
    public const string CameraDisable = "camera:disable";

    public const string AlertEventList = "alertEvent:list";
    public const string AlertEventEvaluate = "alertEvent:evaluate";

    public const string CensusEntityList = "censusEntity:list";
    public const string CensusEntityAdd = "censusEntity:add";
    public const string CensusEntityEdit = "censusEntity:edit";
    public const string CensusEntityDelete = "censusEntity:delete";

    public const string CensusSurveyList = "censusSurvey:list";
    public const string CensusSurveyAdd = "censusSurvey:add";
    public const string CensusSurveyEdit = "censusSurvey:edit";
    public const string CensusSurveyDelete = "censusSurvey:delete";

    public const string CensusCatalogList = "censusCatalog:list";
    public const string CensusCatalogAdd = "censusCatalog:add";
    public const string CensusCatalogEdit = "censusCatalog:edit";
    public const string CensusCatalogDelete = "censusCatalog:delete";

    /// <summary>数据治理(阶段 6.3):同步运维只读 + 隔离数据处置 + 数据质量报表。</summary>
    public const string EtlGovernanceList = "etlGovernance:list";
    public const string QuarantineList = "quarantine:list";
    public const string QuarantineHandle = "quarantine:handle";
    public const string DataQualityList = "dataQuality:list";

    /// <summary>
    /// 门户管理(P3/P4,前后台一体过闸):门户账号审核、供需审核、项目申报审核、公示管理、验收录入、留言处理。
    /// </summary>
    public const string PortalUserAudit = "portalUser:audit";
    public const string PortalSupplyAudit = "portalSupply:audit";
    public const string PortalApplyAudit = "portalApply:audit";
    public const string PortalPublicityManage = "portalPublicity:manage";
    public const string PortalAcceptanceManage = "portalAcceptance:manage";
    public const string PortalMessageManage = "portalMessage:manage";

    /// <summary>
    /// 数据大屏查看(审查 W-2):大屏页面(/screen/*)与统计接口(/api/statistics、/api/device-screen)
    /// 过去仅要求登录,任何已登录账号都能看;现以独立权限码区分"大屏账号"与普通业务账号,
    /// 由角色管理勾选授权(菜单树"数据大屏"目录下的 F 型按钮,目录 Visible=false 不进侧边栏)。
    /// </summary>
    public const string ScreenView = "screen:view";

    /// <summary>
    /// 复合授权策略名(安全审查补充报告 B4)。
    /// 下拉/树端点被多个模块的表单共用(例:摄像机表单需要 DVR 下拉、传感器表单需要地块下拉),
    /// 语义是"任一消费它的页面权限即可",故用 RequireClaim 多值的 OR 形式注册(见 PermissionExtensions)。
    /// </summary>
    public static class DropdownPolicies
    {
        /// <summary>设备型号/通讯设备/DVR 下拉:设备六类表单 + 设备型号页任一查询权限。</summary>
        public const string LedgerDevices = "dropdown:ledgerDevices";

        /// <summary>基地/地块下拉:档案页与挂接它们的设备表单任一查询权限。</summary>
        public const string LedgerArchives = "dropdown:ledgerArchives";

        /// <summary>普查地理域/品种下拉:普查各管理页任一查询权限。</summary>
        public const string CensusCatalogs = "dropdown:censusCatalogs";
    }

    public static IReadOnlyList<string> All { get; } = Array.AsReadOnly<string>(
    [
        UserList, UserAdd, UserEdit, UserDelete, UserResetPwd, UserAssignRole,
        RoleList, RoleAdd, RoleEdit, RoleDelete, RoleAuth,
        AuditList,
        SystemSettingManage,
        BaseList, BaseAdd, BaseEdit, BaseDelete,
        PlotList, PlotAdd, PlotEdit, PlotDelete,
        DeviceClassList, DeviceClassAdd, DeviceClassEdit, DeviceClassDelete,
        DeviceModelList, DeviceModelAdd, DeviceModelEdit, DeviceModelDelete,
        SensorList, SensorAdd, SensorEdit, SensorDelete, SensorEnable, SensorDisable,
        SensorReadingList, SensorReadingAdd,
        ControllerList, ControllerAdd, ControllerEdit, ControllerDelete, ControllerEnable, ControllerDisable, ControllerControl,
        CommList, CommAdd, CommEdit, CommDelete, CommEnable, CommDisable,
        DvrList, DvrAdd, DvrEdit, DvrDelete, DvrEnable, DvrDisable,
        CameraList, CameraAdd, CameraEdit, CameraDelete, CameraEnable, CameraDisable,
        AlertEventList, AlertEventEvaluate,
        CensusEntityList, CensusEntityAdd, CensusEntityEdit, CensusEntityDelete,
        CensusSurveyList, CensusSurveyAdd, CensusSurveyEdit, CensusSurveyDelete,
        CensusCatalogList, CensusCatalogAdd, CensusCatalogEdit, CensusCatalogDelete,
        EtlGovernanceList, QuarantineList, QuarantineHandle, DataQualityList,
        PortalUserAudit, PortalSupplyAudit, PortalApplyAudit, PortalPublicityManage, PortalAcceptanceManage, PortalMessageManage,
        ScreenView,
    ]);
}
