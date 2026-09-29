/**
 * 权限码常量(与后端 AppPermissions.cs 的 `模块:动作` 一一对应)。
 * <Can permission={PERMS.user.add}> 控按钮显隐;RequirePermission 控路由。
 * 按需补充各阶段用到的码,保持与 DbSeeder 种子的 F 型按钮对齐。
 */
export const PERMS = {
  user: {
    list: 'user:list',
    add: 'user:add',
    edit: 'user:edit',
    delete: 'user:delete',
    resetPwd: 'user:resetPwd',
    assignRole: 'user:assignRole',
  },
  role: {
    list: 'role:list',
    add: 'role:add',
    edit: 'role:edit',
    delete: 'role:delete',
    auth: 'role:auth',
  },
  audit: { list: 'audit:list' },
  systemSetting: { manage: 'systemSetting:manage' },
  screen: { view: 'screen:view' },
  base: { list: 'base:list', add: 'base:add', edit: 'base:edit', delete: 'base:delete' },
  plot: { list: 'plot:list', add: 'plot:add', edit: 'plot:edit', delete: 'plot:delete' },
  censusEntity: {
    list: 'censusEntity:list',
    add: 'censusEntity:add',
    edit: 'censusEntity:edit',
    delete: 'censusEntity:delete',
  },
  censusSurvey: {
    list: 'censusSurvey:list',
    add: 'censusSurvey:add',
    edit: 'censusSurvey:edit',
    delete: 'censusSurvey:delete',
  },
  censusCatalog: {
    list: 'censusCatalog:list',
    add: 'censusCatalog:add',
    edit: 'censusCatalog:edit',
    delete: 'censusCatalog:delete',
  },
  deviceClass: {
    list: 'deviceClass:list',
    add: 'deviceClass:add',
    edit: 'deviceClass:edit',
    delete: 'deviceClass:delete',
  },
  deviceModel: {
    list: 'deviceModel:list',
    add: 'deviceModel:add',
    edit: 'deviceModel:edit',
    delete: 'deviceModel:delete',
  },
  // disable 与 enable 分立:后端 state 端点挂 enable,禁用动作补校验 disable(与手写端点时代一致)
  sensor: {
    list: 'sensor:list',
    add: 'sensor:add',
    edit: 'sensor:edit',
    enable: 'sensor:enable',
    disable: 'sensor:disable',
    delete: 'sensor:delete',
  },
  controller: {
    list: 'controller:list',
    add: 'controller:add',
    edit: 'controller:edit',
    enable: 'controller:enable',
    disable: 'controller:disable',
    delete: 'controller:delete',
    control: 'controller:control',
  },
  comm: {
    list: 'comm:list',
    add: 'comm:add',
    edit: 'comm:edit',
    enable: 'comm:enable',
    disable: 'comm:disable',
    delete: 'comm:delete',
  },
  dvr: {
    list: 'dvr:list',
    add: 'dvr:add',
    edit: 'dvr:edit',
    enable: 'dvr:enable',
    disable: 'dvr:disable',
    delete: 'dvr:delete',
  },
  camera: {
    list: 'camera:list',
    add: 'camera:add',
    edit: 'camera:edit',
    enable: 'camera:enable',
    disable: 'camera:disable',
    delete: 'camera:delete',
  },
  // 审查 N4:读数前端经 map-nodes 内嵌 latest 返回,暂无独立 /api/sensor-readings 调用;
  // 码与后端三方(AppPermissions/DbSeeder/LedgerCrud)保持对齐,接入独立读数页时直接消费
  sensorReading: { list: 'sensorReading:list', add: 'sensorReading:add' },
  alertEvent: { list: 'alertEvent:list', evaluate: 'alertEvent:evaluate' },
  quarantine: { list: 'quarantine:list', handle: 'quarantine:handle' },
  etlGovernance: { list: 'etlGovernance:list' },
  dataQuality: { list: 'dataQuality:list' },
  portalUser: { audit: 'portalUser:audit' },
  portalSupply: { audit: 'portalSupply:audit' },
  portalApply: { audit: 'portalApply:audit' },
  portalPublicity: { manage: 'portalPublicity:manage' },
  portalAcceptance: { manage: 'portalAcceptance:manage' },
  portalMessage: { manage: 'portalMessage:manage' },
} as const

/** 七大产业枚举(单点在 @shared/domain/industries,本文件保历史引用路径)。 */
export { INDUSTRY_NAMES as INDUSTRIES } from '@shared/domain/industries'
