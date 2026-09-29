import { Navigate, createBrowserRouter } from 'react-router'
import { PERMS } from '../api/perms'
import { MainLayout } from '../layouts/MainLayout'
import { ScreenLayout, ScreenTheme } from '../pages/screen/ScreenLayout'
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

/**
 * 静态路由表:全部页面懒加载;受保护页面挂在 RequireAuth > MainLayout 之下。
 * 菜单可见性由 auth store 的 navItems(后端菜单折算)控制侧栏渲染;
 * 页面级权限码守卫(RequirePermission):未授权直链落 404,
 * 越权数据访问仍由后端端点策略兜底。
 * 大屏路由(/screen/*,阶段 5)走独立深色主题,届时以嵌套 ThemeProvider 挂入。
 * 只导出 router(懒加载注册表在 ./lazy-pages,二者分离满足 react-refresh 约束)。
 */
export const router = createBrowserRouter([
  {
    element: <AppRoot />,
    // data router 的错误由路由树内部就地捕获,不会冒泡到 RouterProvider 外层
    // ErrorBoundary(main.tsx)——懒加载 chunk 失败必须依赖此处才有人接
    errorElement: <RouteError />,
    children: [
      {
        path: '/login',
        element: (
          <IfAuthedToHome>
            <LoginPage />
          </IfAuthedToHome>
        ),
      },
      { path: '/setup', element: <SetupPage /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <MainLayout />,
            children: [
              // 首页重定向:按当前账号菜单折算的 firstNavPath 落地
              { index: true, element: <HomeRedirect /> },
              { path: '/console/workbench', element: <WorkbenchPage /> },
              // 系统管理(菜单路径 /nyzy/system/*,与后端 DbSeeder 菜单种子契约一致)
              {
                element: <RequirePermission permission={PERMS.user.list} />,
                path: '/nyzy/system/user',
                children: [{ index: true, element: <UserListPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.role.list} />,
                path: '/nyzy/system/role',
                children: [{ index: true, element: <RoleListPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.audit.list} />,
                path: '/nyzy/system/audit',
                children: [{ index: true, element: <AuditListPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.systemSetting.manage} />,
                path: '/nyzy/system/setting',
                children: [{ index: true, element: <SettingPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.screen.view} />,
                path: '/nyzy/system/farmland-calibrate',
                children: [{ index: true, element: <FarmlandCalibratePage /> }],
              },
              // 基础档案(菜单路径 /nyzy/archive/*)
              {
                element: <RequirePermission permission={PERMS.base.list} />,
                path: '/nyzy/archive/base',
                children: [{ index: true, element: <BaseListPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.plot.list} />,
                path: '/nyzy/archive/plot',
                children: [{ index: true, element: <PlotListPage /> }],
              },
              // 资源管理(菜单路径 /nyzy/resource/*)
              {
                element: <RequirePermission permission={PERMS.censusEntity.list} />,
                path: '/nyzy/resource/entity',
                children: [{ index: true, element: <EntityListPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.censusSurvey.list} />,
                path: '/nyzy/resource/variety',
                children: [{ index: true, element: <VarietyPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.censusCatalog.list} />,
                path: '/nyzy/resource/geography',
                children: [{ index: true, element: <GeographyPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.censusSurvey.list} />,
                path: '/nyzy/resource/stats',
                children: [{ index: true, element: <StatsPage /> }],
              },
              // 监控中心(菜单路径 /env/monitor)
              {
                element: <RequirePermission permission={PERMS.screen.view} />,
                path: '/env/monitor',
                children: [{ index: true, element: <MonitorPage /> }],
              },
              // 设备管理(菜单路径 /env/device/*)
              {
                element: <RequirePermission permission={PERMS.deviceClass.list} />,
                path: '/env/device/device-class',
                children: [{ index: true, element: <DeviceClassPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.deviceModel.list} />,
                path: '/env/device/device-model',
                children: [{ index: true, element: <DeviceModelPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.sensor.list} />,
                path: '/env/device/sensor',
                children: [{ index: true, element: <SensorPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.controller.list} />,
                path: '/env/device/controller',
                children: [{ index: true, element: <ControllerPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.comm.list} />,
                path: '/env/device/comm',
                children: [{ index: true, element: <CommPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.dvr.list} />,
                path: '/env/device/dvr',
                children: [{ index: true, element: <DvrPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.camera.list} />,
                path: '/env/device/camera',
                children: [{ index: true, element: <CameraPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.alertEvent.list} />,
                path: '/env/device/alert-event',
                children: [{ index: true, element: <AlertEventPage /> }],
              },
              // 数据治理(菜单路径 /etl/*)
              {
                element: <RequirePermission permission={PERMS.etlGovernance.list} />,
                path: '/etl/sync-status',
                children: [{ index: true, element: <SyncStatusPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.quarantine.list} />,
                path: '/etl/quarantine',
                children: [{ index: true, element: <QuarantinePage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.dataQuality.list} />,
                path: '/etl/data-quality',
                children: [{ index: true, element: <DataQualityPage /> }],
              },
              // 门户管理(菜单路径 /nyzy/portal/*)
              {
                element: <RequirePermission permission={PERMS.portalUser.audit} />,
                path: '/nyzy/portal/user-audit',
                children: [{ index: true, element: <PortalUserAuditPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.portalSupply.audit} />,
                path: '/nyzy/portal/supply-audit',
                children: [{ index: true, element: <PortalSupplyAuditPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.portalApply.audit} />,
                path: '/nyzy/portal/apply-audit',
                children: [{ index: true, element: <PortalApplyAuditPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.portalPublicity.manage} />,
                path: '/nyzy/portal/publicity',
                children: [{ index: true, element: <PortalPublicityPage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.portalAcceptance.manage} />,
                path: '/nyzy/portal/acceptance',
                children: [{ index: true, element: <PortalAcceptancePage /> }],
              },
              {
                element: <RequirePermission permission={PERMS.portalMessage.manage} />,
                path: '/nyzy/portal/messages',
                children: [{ index: true, element: <PortalMessagePage /> }],
              },
              { path: '/404', element: <NotFoundPage /> },
            ],
          },
          // 大屏域:与 MainLayout 平级(无管理端骨架),独立深色主题 + ScreenLayout 壳;
          // 置于 RequireAuth 内以保证整页直链时先完成登录态探测,RequirePermission 才可信
          {
            element: <RequirePermission permission={PERMS.screen.view} />,
            children: [
              {
                element: (
                  <ScreenTheme>
                    <ScreenLayout />
                  </ScreenTheme>
                ),
                children: [
                  { path: '/screen', element: <Navigate to="/screen/industry" replace /> },
                  { path: '/screen/industry', element: <IndustryScreen /> },
                  { path: '/screen/industry/:type', element: <IndustryDetailScreen /> },
                  { path: '/screen/power', element: <PowerScreen /> },
                  { path: '/screen/device', element: <DeviceInfoScreen /> },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
