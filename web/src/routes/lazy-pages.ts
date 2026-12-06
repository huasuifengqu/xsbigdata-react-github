import { lazy } from 'react'

/**
 * 懒加载页面注册表(与路由表分文件,满足 react-refresh 的 only-export-components 约束)。
 * 每个页面入口命名导出组件,lazy 注册集中在此;新增页面先在此登记再进路由表。
 */
export const LoginPage = lazy(() =>
  import('../pages/login').then((m) => ({ default: m.LoginPage })),
)
export const SetupPage = lazy(() =>
  import('../pages/setup').then((m) => ({ default: m.SetupPage })),
)
export const NotFoundPage = lazy(() =>
  import('../pages/not-found').then((m) => ({ default: m.NotFoundPage })),
)
export const loadWorkbench = () => import('../pages/workbench')
export const WorkbenchPage = lazy(() => loadWorkbench().then((m) => ({ default: m.WorkbenchPage })))
export const UserListPage = lazy(() =>
  import('../pages/system/user').then((m) => ({ default: m.UserListPage })),
)
export const RoleListPage = lazy(() =>
  import('../pages/system/role').then((m) => ({ default: m.RoleListPage })),
)
export const AuditListPage = lazy(() =>
  import('../pages/system/audit').then((m) => ({ default: m.AuditListPage })),
)
export const SettingPage = lazy(() =>
  import('../pages/system/setting').then((m) => ({ default: m.SettingPage })),
)
export const FarmlandCalibratePage = lazy(() =>
  import('../pages/system/farmland-calibrate').then((m) => ({ default: m.FarmlandCalibratePage })),
)
export const BaseListPage = lazy(() =>
  import('../pages/archive/base').then((m) => ({ default: m.BaseListPage })),
)
export const PlotListPage = lazy(() =>
  import('../pages/archive/plot').then((m) => ({ default: m.PlotListPage })),
)
export const EntityListPage = lazy(() =>
  import('../pages/census/entity').then((m) => ({ default: m.EntityListPage })),
)
export const VarietyPage = lazy(() =>
  import('../pages/census/variety').then((m) => ({ default: m.VarietyPage })),
)
export const GeographyPage = lazy(() =>
  import('../pages/census/geography').then((m) => ({ default: m.GeographyPage })),
)
export const StatsPage = lazy(() =>
  import('../pages/census/stats').then((m) => ({ default: m.StatsPage })),
)
export const DeviceClassPage = lazy(() =>
  import('../pages/device/deviceClass').then((m) => ({ default: m.DeviceClassPage })),
)
export const DeviceModelPage = lazy(() =>
  import('../pages/device/deviceModel').then((m) => ({ default: m.DeviceModelPage })),
)
export const SensorPage = lazy(() =>
  import('../pages/device/sensor').then((m) => ({ default: m.SensorPage })),
)
export const ControllerPage = lazy(() =>
  import('../pages/device/controller').then((m) => ({ default: m.ControllerPage })),
)
export const CommPage = lazy(() =>
  import('../pages/device/comm').then((m) => ({ default: m.CommPage })),
)
export const DvrPage = lazy(() =>
  import('../pages/device/dvr').then((m) => ({ default: m.DvrPage })),
)
export const CameraPage = lazy(() =>
  import('../pages/device/camera').then((m) => ({ default: m.CameraPage })),
)
export const AlertEventPage = lazy(() =>
  import('../pages/device/alertEvent').then((m) => ({ default: m.AlertEventPage })),
)
export const MonitorPage = lazy(() =>
  import('../pages/monitor').then((m) => ({ default: m.MonitorPage })),
)
export const SyncStatusPage = lazy(() =>
  import('../pages/etl/syncStatus').then((m) => ({ default: m.SyncStatusPage })),
)
export const QuarantinePage = lazy(() =>
  import('../pages/etl/quarantine').then((m) => ({ default: m.QuarantinePage })),
)
export const DataQualityPage = lazy(() =>
  import('../pages/etl/dataQuality').then((m) => ({ default: m.DataQualityPage })),
)
export const PortalUserAuditPage = lazy(() =>
  import('../pages/portal/userAudit').then((m) => ({ default: m.PortalUserAuditPage })),
)
export const PortalSupplyAuditPage = lazy(() =>
  import('../pages/portal/supplyAudit').then((m) => ({ default: m.PortalSupplyAuditPage })),
)
export const PortalApplyAuditPage = lazy(() =>
  import('../pages/portal/applyAudit').then((m) => ({ default: m.PortalApplyAuditPage })),
)
export const PortalPublicityPage = lazy(() =>
  import('../pages/portal/publicityManage').then((m) => ({ default: m.PortalPublicityPage })),
)
export const PortalAcceptancePage = lazy(() =>
  import('../pages/portal/acceptanceManage').then((m) => ({ default: m.PortalAcceptancePage })),
)
export const PortalMessagePage = lazy(() =>
  import('../pages/portal/messageManage').then((m) => ({ default: m.PortalMessagePage })),
)
export const IndustryScreen = lazy(() =>
  import('../pages/screen/IndustryScreen').then((m) => ({ default: m.IndustryScreen })),
)
export const IndustryDetailScreen = lazy(() =>
  import('../pages/screen/IndustryDetailScreen').then((m) => ({ default: m.IndustryDetailScreen })),
)
export const PowerScreen = lazy(() =>
  import('../pages/screen/PowerScreen').then((m) => ({ default: m.PowerScreen })),
)
export const DeviceInfoScreen = lazy(() =>
  import('../pages/screen/DeviceInfoScreen').then((m) => ({ default: m.DeviceInfoScreen })),
)
export const OpenSourceLicensesPage = lazy(() =>
  import('../pages/legal').then((m) => ({ default: m.OpenSourceLicensesPage })),
)
