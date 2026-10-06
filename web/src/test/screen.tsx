import { ScreenLayout, ScreenTheme } from '@/pages/screen/ScreenLayout'
import { useAuthStore } from '@/stores/auth'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { render } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import type { ReactElement } from 'react'

/**
 * 大屏页面冒烟装配(与生产路由 /screen/* 同构,test/ui.tsx 的大屏版):
 * - ScreenTheme 深色嵌套 + ScreenLayout 壳挂在根路由,子屏经 Outlet 渲染;
 * - zhCN locale 与 test/ui 同口径;QueryClient 关闭重试,错误态用例即时落定;
 * - 子屏路径平铺为根的绝对路径子路由(/screen/industry、/screen/industry/$type、
 *   /screen/power、/screen/device),壳不参与路径——与生产树"壳为无 path 布局层、
 *   页面路径在页面路由"的形态等价;
 * - path 直接给完整路由(如 /screen/industry/liangyou);
 * - industryFallback 供"非法产业码重定向回 /screen/industry"的落点断言;
 * - TanStack 的路由匹配在挂载后的微任务里落 DOM,本装配 await router.load() 后
 *   返回——消费点 await 一次即可同步断言首屏。
 */
export async function renderScreenPage(
  path: string,
  element: ReactElement,
  opts?: { permissions?: string[]; industryFallback?: ReactElement | undefined },
) {
  useAuthStore.setState({
    me: {
      user: { id: 1, username: 'admin', displayName: '管理员', roles: ['超级管理员'] },
      permissions: opts?.permissions ?? [],
      menus: [],
      scope: { scopeAll: true, bases: [], currentBaseId: null },
    },
  } as never)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })

  const rootRoute = createRootRoute({
    component: () => (
      <ScreenTheme>
        <ScreenLayout />
      </ScreenTheme>
    ),
  })
  const industryRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/screen/industry',
    component: () => opts?.industryFallback ?? element,
  })
  const industryDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/screen/industry/$type',
    component: () => element,
  })
  const powerRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/screen/power',
    component: () => element,
  })
  const deviceRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/screen/device',
    component: () => element,
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([industryRoute, industryDetailRoute, powerRoute, deviceRoute]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })

  const utils = render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ConfigProvider>,
  )
  await router.load()
  return utils
}
