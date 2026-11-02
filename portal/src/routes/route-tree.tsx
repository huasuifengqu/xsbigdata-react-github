import { loginSearchSchema } from '@shared/schema/search'
import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import type { ComponentType } from 'react'

import { PortalLayout } from '../layouts/PortalLayout'
import { IfPortalAuthedToHome, RequirePortalAuth, RouteError } from './guards'
import {
  ArticleListView,
  ExpertMessagesView,
  HomePage,
  LoginPage,
  MyMessagesView,
  MyProjectView,
  MySupplyView,
  NotFound,
  OpenSourceLicensesPage,
  ProfileView,
  ProjectListView,
  RegisterPage,
  SupplyListView,
  SupplyPublishView,
} from './lazy-pages'
import {
  ApplyRoute,
  ArticleDetailRoute,
  ProjectDetailRoute,
  SupplyDetailRoute,
  SupplyEditRoute,
} from './param-routes'

/**
 * 门户路由树(代码式路由:getParentRoute 链 + addChildren 手动装配;无生成产物,
 * 类型注册走文件尾的 Register 声明合并)。1c 批次起接线 main.tsx,旧
 * createBrowserRouter 树(routes/index.tsx)已退役删除;路径与守卫层级与旧树逐条
 * 对应,动态段语法换算只发生在这一层(':id' → '$id')。
 * 路径清单由 route-tree.test.tsx 的常驻快照钉住(漏装/多装/参数改名当场红)。
 */

/** 应用根:渲染期异常(含懒加载 chunk 失败)由 errorComponent 就地接管——现树三个
 * 顶层路由各自挂 errorElement,这里逐条对应之外再在 root 兜一层整树兜底(接管层级
 * 不变,就近者优先);未知路由 404 由 notFoundComponent 渲染(对应现树守卫组末尾的
 * '*'——显式 404 页面、不转 splat、不静默重定向) */
const rootRoute = createRootRoute({
  errorComponent: RouteError,
  notFoundComponent: NotFound,
})

// ── 登录守卫组:对应旧树 path:'/' 挂 RequirePortalAuth 的那一层。'/' 的 URL 落点
// 本来就由组内 index 路由承载(旧树同构),外壳自身不贡献 URL 段,故转写为 pathless
// 组——TanStack 的无 path 路由必须写显式 id。守卫内部已适配 TanStack(effect 式
// 跳转经 useGuardRedirect,Outlet 同名直换)
const guardedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'portal-guarded',
  component: RequirePortalAuth,
  // data router 的错误由路由树内部就地捕获,不会冒泡到 RouterProvider 外层
  // ErrorBoundary(main.tsx)——懒加载 chunk 失败必须依赖此处才有人接
  errorComponent: RouteError,
})

// ── 布局组:对应现树的无 path PortalLayout 包装层(页面壳),同为 pathless 路由
const layoutRoute = createRoute({
  getParentRoute: () => guardedRoute,
  id: 'portal-layout',
  component: PortalLayout,
})

/** 公开页装配:IfPortalAuthedToHome 是 children 形态守卫(已登录访问直接回首页),
 * 路由层的 component 只收组件不收 children,用工厂闭包还原现树的
 * <IfPortalAuthedToHome><页面 /></IfPortalAuthedToHome> 嵌套 */
const publicPage = (Page: ComponentType) => () => (
  <IfPortalAuthedToHome>
    <Page />
  </IfPortalAuthedToHome>
)

// '/' 落点:旧树的 index 形态在 TanStack 里就是 path '/'
const homeRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: '/',
  component: HomePage,
})
// /news↔/policy 共用列表组件,经 path 区分栏目
const newsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'news',
  component: ArticleListView,
})
const policyRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'policy',
  component: ArticleListView,
})
// 动态段:'article/:id' → 'article/$id';param-routes 装配层按 from 精确取参
// (useParams 类型化),本层只负责路径与组件的对应
const articleDetailRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'article/$id',
  component: ArticleDetailRoute,
})
const supplyRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'supply',
  component: SupplyListView,
})
const supplyDetailRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'supply/$id',
  component: SupplyDetailRoute,
})
const supplyPublishRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'supply/publish',
  component: SupplyPublishView,
})
const supplyEditRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'supply/$id/edit',
  component: SupplyEditRoute,
})
const mySupplyRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'my-supply',
  component: MySupplyView,
})
const projectsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'projects',
  component: ProjectListView,
})
const projectDetailRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'projects/$id',
  component: ProjectDetailRoute,
})
const projectApplyRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'projects/$id/apply',
  component: ApplyRoute,
})
const myProjectsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'my-projects',
  component: MyProjectView,
})
const myMessagesRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'my-messages',
  component: MyMessagesView,
})
const expertMessagesRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'expert-messages',
  component: ExpertMessagesView,
})
const profileRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'me',
  component: ProfileView,
})
// ── 公开页:脱离守卫组直挂 root(与现树同层级,不受 RequirePortalAuth 拦截),
// 已登录访问由 publicPage 闭包引回首页
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  validateSearch: loginSearchSchema,
  component: publicPage(LoginPage),
  errorComponent: RouteError,
})
const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/register',
  component: publicPage(RegisterPage),
  errorComponent: RouteError,
})
// 开源组件声明:与 /login 同级无条件可达——读声明不应先要会话(合规声明页的既有口径);
// 登录页脚与门户页脚都指向这里,故不可放进 RequirePortalAuth 守卫组
const openSourceLicensesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/open-source-licenses',
  component: OpenSourceLicensesPage,
  errorComponent: RouteError,
})

// 手动装配(代码式路由没有生成器):层级与旧 createBrowserRouter 树的嵌套 1:1 对应;
// 旧树末尾的 '*' 不落任何 splat 路径,404 由 rootRoute.notFoundComponent 承载
export const routeTree = rootRoute.addChildren([
  guardedRoute.addChildren([
    layoutRoute.addChildren([
      homeRoute,
      newsRoute,
      policyRoute,
      articleDetailRoute,
      supplyRoute,
      supplyDetailRoute,
      supplyPublishRoute,
      supplyEditRoute,
      mySupplyRoute,
      projectsRoute,
      projectDetailRoute,
      projectApplyRoute,
      myProjectsRoute,
      myMessagesRoute,
      expertMessagesRoute,
      profileRoute,
    ]),
  ]),
  loginRoute,
  registerRoute,
  openSourceLicensesRoute,
])

// 路由切换默认启用 View Transitions API(document.startViewTransition 缺失的浏览器与
// jsdom 由路由内部特性探测自动直切,零兼容分支);减弱动态效果下转场动画在
// styles/global.css 按 prefers-reduced-motion 关闭
export const router = createRouter({ routeTree, defaultViewTransition: true })

// 全局类型注册(声明合并):此后全仓 useNavigate/useParams 的字面量类型由此生效。
// 本文件是门户路由类型的唯一出处(main.tsx 挂本文件的 router 实例)。
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

// 门户跨页 history state 清单(声明合并扩展 TanStack 的 HistoryState——navigate 的
// state 参数类型是已知键的更新器,自定义键必须先在此登记):
// - registered:注册成功跳登录页的回执标记(Register → Login,登录页读后即展示)
declare module '@tanstack/history' {
  interface HistoryState {
    registered?: boolean
  }
}
