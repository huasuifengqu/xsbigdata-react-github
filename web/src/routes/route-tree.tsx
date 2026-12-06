import { useGuardRedirect } from '@shared/hooks/useGuardRedirect'
import { loginSearchSchema } from '@shared/schema/search'
import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { lazy } from 'react'

import { PERMS } from '../api/perms'
import {
  AppRoot,
  HomeRedirect,
  IfAuthedToHome,
  RequireAuth,
  RequirePermission,
  RouteError,
} from './guards'
import {
  AlertEventPage,
  AuditListPage,
  BaseListPage,
  CameraPage,
  CommPage,
  ControllerPage,
  DataQualityPage,
  DeviceClassPage,
  DeviceInfoScreen,
  DeviceModelPage,
  DvrPage,
  EntityListPage,
  FarmlandCalibratePage,
  GeographyPage,
  IndustryDetailScreen,
  IndustryScreen,
  LoginPage,
  MonitorPage,
  NotFoundPage,
  OpenSourceLicensesPage,
  PlotListPage,
  PortalAcceptancePage,
  PortalApplyAuditPage,
  PortalMessagePage,
  PortalPublicityPage,
  PortalSupplyAuditPage,
  PortalUserAuditPage,
  PowerScreen,
  QuarantinePage,
  RoleListPage,
  SensorPage,
  SettingPage,
  SetupPage,
  StatsPage,
  SyncStatusPage,
  UserListPage,
  VarietyPage,
  WorkbenchPage,
} from './lazy-pages'

const MainLayout = lazy(() =>
  import('../layouts/MainLayout').then((m) => ({ default: m.MainLayout })),
)
const ScreenShell = lazy(() =>
  import('../pages/screen/ScreenLayout').then((m) => ({ default: m.ScreenShell })),
)

// TanStack Router 侧的路由树(代码式路由,getParentRoute 链 + addChildren 手动装配;
// 无生成产物,类型注册走文件尾的 Register 声明合并)。本文件自旧 createBrowserRouter
// 树(routes/index.tsx,已于批次 1b 接线日退役)1:1 转写而来,现挂 main.tsx,
// 是全仓路由字面量类型的唯一出处;URL 一字不改由 route-tree.test.tsx 的路径清单
// 快照常驻钉住。

/** 应用根:统一懒加载 Suspense 边界在 AppRoot(实际页面由子路由渲染);
 * 渲染期异常(含懒加载 chunk 失败)由 errorComponent 就地接管——路由树内部的错误
 * 不会冒泡到 RouterProvider 外层 ErrorBoundary,chunk 失败必须依赖此处才有人接;
 * 未知路由由 notFoundComponent 渲染 404(对应旧树末尾的 path:'*'——显式 404、
 * 不转 splat 路由)。 */
const rootRoute = createRootRoute({
  component: AppRoot,
  errorComponent: RouteError,
  notFoundComponent: NotFoundPage,
})

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  validateSearch: loginSearchSchema,
  component: () => (
    <IfAuthedToHome>
      <LoginPage />
    </IfAuthedToHome>
  ),
})
const setupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/setup',
  component: SetupPage,
})

// 无 path 的包装层(守卫组/布局壳)必须写显式 id:TanStack 对 pathless 路由不写 id
// 直接报错。鉴权守卫组:启动时探测一次 /api/auth/me,未登录跳 /login(带 redirect)
const requireAuthRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'require-auth',
  component: RequireAuth,
})
const mainLayoutRoute = createRoute({
  getParentRoute: () => requireAuthRoute,
  id: 'main-layout',
  component: MainLayout,
})

// 首页重定向:按当前账号菜单折算的 firstNavPath 落地(旧树的 index 路由,
// TanStack 对应形态是 path: '/')
const homeRoute = createRoute({
  getParentRoute: () => mainLayoutRoute,
  path: '/',
  component: HomeRedirect,
})
const workbenchRoute = createRoute({
  getParentRoute: () => mainLayoutRoute,
  path: '/console/workbench',
  component: WorkbenchPage,
})

// 页面级权限码守卫组:未授权直链落 404,与侧栏"未授权菜单不渲染"保持一致,
// 直链不暴露页面存在性;越权数据访问仍由后端端点策略兜底。旧树把 path 挂在守卫
// 节点上、由 index 子路由渲染页面;这里保持守卫为无 path 布局层、页面路径平移到
// 页面路由(nkyoa 同款范式)。RequirePermission 是 Outlet 形态守卫(无权限经
// useGuardRedirect effect 落 404、有权限渲染 Outlet),直接作布局组件,与旧树的
// element: <RequirePermission/> 同构。id 自业务路径尾段派生,唯一性由路径唯一性背书。
const withPerm = (permission: string, path: string) =>
  createRoute({
    getParentRoute: () => mainLayoutRoute,
    id: `perm-${path.split('/').at(-1) ?? path}`,
    component: () => <RequirePermission permission={permission} />,
  })

// 系统管理(菜单路径 /nyzy/system/*,与后端 DbSeeder 菜单种子契约一致)
const userGate = withPerm(PERMS.user.list, '/nyzy/system/user')
const userRoute = createRoute({
  getParentRoute: () => userGate,
  path: '/nyzy/system/user',
  component: UserListPage,
})
const roleGate = withPerm(PERMS.role.list, '/nyzy/system/role')
const roleRoute = createRoute({
  getParentRoute: () => roleGate,
  path: '/nyzy/system/role',
  component: RoleListPage,
})
const auditGate = withPerm(PERMS.audit.list, '/nyzy/system/audit')
const auditRoute = createRoute({
  getParentRoute: () => auditGate,
  path: '/nyzy/system/audit',
  component: AuditListPage,
})
const settingGate = withPerm(PERMS.systemSetting.manage, '/nyzy/system/setting')
const settingRoute = createRoute({
  getParentRoute: () => settingGate,
  path: '/nyzy/system/setting',
  component: SettingPage,
})
const farmlandCalibrateGate = withPerm(PERMS.screen.view, '/nyzy/system/farmland-calibrate')
const farmlandCalibrateRoute = createRoute({
  getParentRoute: () => farmlandCalibrateGate,
  path: '/nyzy/system/farmland-calibrate',
  component: FarmlandCalibratePage,
})

// 基础档案(菜单路径 /nyzy/archive/*)
const baseGate = withPerm(PERMS.base.list, '/nyzy/archive/base')
const baseRoute = createRoute({
  getParentRoute: () => baseGate,
  path: '/nyzy/archive/base',
  component: BaseListPage,
})
const plotGate = withPerm(PERMS.plot.list, '/nyzy/archive/plot')
const plotRoute = createRoute({
  getParentRoute: () => plotGate,
  path: '/nyzy/archive/plot',
  component: PlotListPage,
})

// 资源管理(菜单路径 /nyzy/resource/*)
const entityGate = withPerm(PERMS.censusEntity.list, '/nyzy/resource/entity')
const entityRoute = createRoute({
  getParentRoute: () => entityGate,
  path: '/nyzy/resource/entity',
  component: EntityListPage,
})
const varietyGate = withPerm(PERMS.censusSurvey.list, '/nyzy/resource/variety')
const varietyRoute = createRoute({
  getParentRoute: () => varietyGate,
  path: '/nyzy/resource/variety',
  component: VarietyPage,
})
const geographyGate = withPerm(PERMS.censusCatalog.list, '/nyzy/resource/geography')
const geographyRoute = createRoute({
  getParentRoute: () => geographyGate,
  path: '/nyzy/resource/geography',
  component: GeographyPage,
})
const statsGate = withPerm(PERMS.censusSurvey.list, '/nyzy/resource/stats')
const statsRoute = createRoute({
  getParentRoute: () => statsGate,
  path: '/nyzy/resource/stats',
  component: StatsPage,
})

// 监控中心(菜单路径 /env/monitor)
const monitorGate = withPerm(PERMS.screen.view, '/env/monitor')
const monitorRoute = createRoute({
  getParentRoute: () => monitorGate,
  path: '/env/monitor',
  component: MonitorPage,
})

// 设备管理(菜单路径 /env/device/*)
const deviceClassGate = withPerm(PERMS.deviceClass.list, '/env/device/device-class')
const deviceClassRoute = createRoute({
  getParentRoute: () => deviceClassGate,
  path: '/env/device/device-class',
  component: DeviceClassPage,
})
const deviceModelGate = withPerm(PERMS.deviceModel.list, '/env/device/device-model')
const deviceModelRoute = createRoute({
  getParentRoute: () => deviceModelGate,
  path: '/env/device/device-model',
  component: DeviceModelPage,
})
const sensorGate = withPerm(PERMS.sensor.list, '/env/device/sensor')
const sensorRoute = createRoute({
  getParentRoute: () => sensorGate,
  path: '/env/device/sensor',
  component: SensorPage,
})
const controllerGate = withPerm(PERMS.controller.list, '/env/device/controller')
const controllerRoute = createRoute({
  getParentRoute: () => controllerGate,
  path: '/env/device/controller',
  component: ControllerPage,
})
const commGate = withPerm(PERMS.comm.list, '/env/device/comm')
const commRoute = createRoute({
  getParentRoute: () => commGate,
  path: '/env/device/comm',
  component: CommPage,
})
const dvrGate = withPerm(PERMS.dvr.list, '/env/device/dvr')
const dvrRoute = createRoute({
  getParentRoute: () => dvrGate,
  path: '/env/device/dvr',
  component: DvrPage,
})
const cameraGate = withPerm(PERMS.camera.list, '/env/device/camera')
const cameraRoute = createRoute({
  getParentRoute: () => cameraGate,
  path: '/env/device/camera',
  component: CameraPage,
})
const alertEventGate = withPerm(PERMS.alertEvent.list, '/env/device/alert-event')
const alertEventRoute = createRoute({
  getParentRoute: () => alertEventGate,
  path: '/env/device/alert-event',
  component: AlertEventPage,
})

// 数据治理(菜单路径 /etl/*)
const syncStatusGate = withPerm(PERMS.etlGovernance.list, '/etl/sync-status')
const syncStatusRoute = createRoute({
  getParentRoute: () => syncStatusGate,
  path: '/etl/sync-status',
  component: SyncStatusPage,
})
const quarantineGate = withPerm(PERMS.quarantine.list, '/etl/quarantine')
const quarantineRoute = createRoute({
  getParentRoute: () => quarantineGate,
  path: '/etl/quarantine',
  component: QuarantinePage,
})
const dataQualityGate = withPerm(PERMS.dataQuality.list, '/etl/data-quality')
const dataQualityRoute = createRoute({
  getParentRoute: () => dataQualityGate,
  path: '/etl/data-quality',
  component: DataQualityPage,
})

// 门户管理(菜单路径 /nyzy/portal/*)
const portalUserAuditGate = withPerm(PERMS.portalUser.audit, '/nyzy/portal/user-audit')
const portalUserAuditRoute = createRoute({
  getParentRoute: () => portalUserAuditGate,
  path: '/nyzy/portal/user-audit',
  component: PortalUserAuditPage,
})
const portalSupplyAuditGate = withPerm(PERMS.portalSupply.audit, '/nyzy/portal/supply-audit')
const portalSupplyAuditRoute = createRoute({
  getParentRoute: () => portalSupplyAuditGate,
  path: '/nyzy/portal/supply-audit',
  component: PortalSupplyAuditPage,
})
const portalApplyAuditGate = withPerm(PERMS.portalApply.audit, '/nyzy/portal/apply-audit')
const portalApplyAuditRoute = createRoute({
  getParentRoute: () => portalApplyAuditGate,
  path: '/nyzy/portal/apply-audit',
  component: PortalApplyAuditPage,
})
const portalPublicityGate = withPerm(PERMS.portalPublicity.manage, '/nyzy/portal/publicity')
const portalPublicityRoute = createRoute({
  getParentRoute: () => portalPublicityGate,
  path: '/nyzy/portal/publicity',
  component: PortalPublicityPage,
})
const portalAcceptanceGate = withPerm(PERMS.portalAcceptance.manage, '/nyzy/portal/acceptance')
const portalAcceptanceRoute = createRoute({
  getParentRoute: () => portalAcceptanceGate,
  path: '/nyzy/portal/acceptance',
  component: PortalAcceptancePage,
})
const portalMessagesGate = withPerm(PERMS.portalMessage.manage, '/nyzy/portal/messages')
const portalMessagesRoute = createRoute({
  getParentRoute: () => portalMessagesGate,
  path: '/nyzy/portal/messages',
  component: PortalMessagePage,
})

// 显式 404 落点:/404 可导航直达(守卫重定向的目标页),与根 notFoundComponent
// 各司其职——后者只接未知路径
const notFoundRoute = createRoute({
  getParentRoute: () => mainLayoutRoute,
  path: '/404',
  component: NotFoundPage,
})
// 开源组件声明(页脚入口):登录即可访问,不挂页面权限码(合规声明对所有员工可见)
const openSourceLicensesRoute = createRoute({
  getParentRoute: () => mainLayoutRoute,
  path: '/open-source-licenses',
  component: OpenSourceLicensesPage,
})

// 大屏域:与 MainLayout 平级(无管理端骨架),独立深色主题 + ScreenLayout 壳;
// 置于鉴权守卫组内以保证整页直链时先完成登录态探测,RequirePermission 才可信
const screenDomainGate = createRoute({
  getParentRoute: () => requireAuthRoute,
  id: 'perm-screen-domain',
  component: () => <RequirePermission permission={PERMS.screen.view} />,
})
const screenShellRoute = createRoute({
  getParentRoute: () => screenDomainGate,
  id: 'screen-shell',
  component: ScreenShell,
})
// /screen 落产业大屏(旧树的原地重定向):跳转经 useGuardRedirect effect 落位——
// TanStack 的 <Navigate> 组件以 props 对象身份为去重基准,本路由在转场异步窗口内
// 每帧重渲染都会构造新 props 而无限重启导航(守卫同款教训);等待窗口渲染 null,
// 与旧 <Navigate> 的渲染形态一致。
function ScreenIndexRedirect() {
  useGuardRedirect('/screen/industry')
  return null
}
const screenIndexRoute = createRoute({
  getParentRoute: () => screenShellRoute,
  path: '/screen',
  component: ScreenIndexRedirect,
})
const industryRoute = createRoute({
  getParentRoute: () => screenShellRoute,
  path: '/screen/industry',
  component: IndustryScreen,
})
// 产业详情 path 用产业码(liangyou/shucai/…,中文名亦可直入),动态段 $type
// 对应旧树的 :type
const industryDetailRoute = createRoute({
  getParentRoute: () => screenShellRoute,
  path: '/screen/industry/$type',
  component: IndustryDetailScreen,
})
const powerRoute = createRoute({
  getParentRoute: () => screenShellRoute,
  path: '/screen/power',
  component: PowerScreen,
})
const deviceScreenRoute = createRoute({
  getParentRoute: () => screenShellRoute,
  path: '/screen/device',
  component: DeviceInfoScreen,
})

// 手动装配(代码式路由没有生成器):层级与 routes/index.tsx 的 children 嵌套 1:1 对应
export const routeTree = rootRoute.addChildren([
  loginRoute,
  setupRoute,
  requireAuthRoute.addChildren([
    mainLayoutRoute.addChildren([
      homeRoute,
      workbenchRoute,
      userGate.addChildren([userRoute]),
      roleGate.addChildren([roleRoute]),
      auditGate.addChildren([auditRoute]),
      settingGate.addChildren([settingRoute]),
      farmlandCalibrateGate.addChildren([farmlandCalibrateRoute]),
      baseGate.addChildren([baseRoute]),
      plotGate.addChildren([plotRoute]),
      entityGate.addChildren([entityRoute]),
      varietyGate.addChildren([varietyRoute]),
      geographyGate.addChildren([geographyRoute]),
      statsGate.addChildren([statsRoute]),
      monitorGate.addChildren([monitorRoute]),
      deviceClassGate.addChildren([deviceClassRoute]),
      deviceModelGate.addChildren([deviceModelRoute]),
      sensorGate.addChildren([sensorRoute]),
      controllerGate.addChildren([controllerRoute]),
      commGate.addChildren([commRoute]),
      dvrGate.addChildren([dvrRoute]),
      cameraGate.addChildren([cameraRoute]),
      alertEventGate.addChildren([alertEventRoute]),
      syncStatusGate.addChildren([syncStatusRoute]),
      quarantineGate.addChildren([quarantineRoute]),
      dataQualityGate.addChildren([dataQualityRoute]),
      portalUserAuditGate.addChildren([portalUserAuditRoute]),
      portalSupplyAuditGate.addChildren([portalSupplyAuditRoute]),
      portalApplyAuditGate.addChildren([portalApplyAuditRoute]),
      portalPublicityGate.addChildren([portalPublicityRoute]),
      portalAcceptanceGate.addChildren([portalAcceptanceRoute]),
      portalMessagesGate.addChildren([portalMessagesRoute]),
      openSourceLicensesRoute,
      notFoundRoute,
    ]),
    screenDomainGate.addChildren([
      screenShellRoute.addChildren([
        screenIndexRoute,
        industryRoute,
        industryDetailRoute,
        powerRoute,
        deviceScreenRoute,
      ]),
    ]),
  ]),
])

// M-P3:hover/focus 等意图信号即预载目标路由 chunk(页面全部 lazy 分包),
// 点进菜单前已完成加载,转场零等待;不选 'render'(挂载才载会闪白)/'viewport'(过度预载)
// defaultViewTransition:SPA 内导航经浏览器 startViewTransition 包裹,默认 cross-fade 渐变
// (样式见 global.css 的 reduced-motion 关停口);不支持的浏览器自动跳过,零风险
export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  defaultViewTransition: true,
})

// 全局类型注册(声明合并):接线日后本文件是路由字面量类型的唯一出处
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
