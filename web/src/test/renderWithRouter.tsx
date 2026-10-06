import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterContextProvider,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
} from '@tanstack/react-router'
import { render } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import type { ReactElement, ReactNode } from 'react'

/**
 * TanStack Router 的测试装配（官方 setup-testing 工厂的仓内形态）：内存历史 + 即席
 * 路由树 + RouterProvider，包进 ConfigProvider（zhCN，与生产 XsTheme 的 locale 同口径，
 * 空态"暂无数据"等文案判据依赖它）+ QueryClientProvider 的固定两层；每次一份全新
 * QueryClient（重试关闭，错误态用例即时落定）。即席路由树不注册全局类型（Register
 * 只属于生产路由树 route-tree.tsx，见档案 §9-8）。
 *
 * 被测页面的路由表与生产树无关：这里只搭"该页能在某地址渲染"的最小舞台，生产树的
 * 接线（守卫嵌套/互导）由 route-tree.test.tsx 钉住，两边分工不同。
 *
 * 异步返回：TanStack 的路由匹配在 RouterProvider 挂载后的微任务里才落 DOM
 * （官方测试样例因此一律以 findBy/waitFor 开头）。本装配 await router.load() 后返回，
 * 把"初始地址已匹配完成"变成装配的出口契约——消费点 await 一次即可同步断言首屏。
 */

export interface RouterHarnessOptions {
  /** 被测元素挂载的路由（收旧路由器语法的 `:id`，内部换算 TanStack 的 `$id`）；
   * 默认 '$' 通配——不关心地址时直接渲染 */
  path?: string
  /** 初始地址（可带查询串），默认取 path；页面读 useParams/search 时在这里给值 */
  route?: string
}

export async function renderWithRouter(ui: ReactElement, options: RouterHarnessOptions = {}) {
  const { path = '$', route } = options
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

  const rootRoute = createRootRoute({ component: Outlet })
  // path 归一：'*' 是旧路由器的通配语法，TanStack 的对应物是 splat '$'；
  // 动态段 :id → $id（仅测试入口换算，生产树由 route-tree.tsx 直接装配）
  const normalizedPath = path === '*' ? '$' : path.replaceAll(/:([A-Za-z_][A-Za-z0-9_]*)/g, '$$$1')
  const pageRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: normalizedPath,
    component: () => ui,
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([pageRoute]),
    history: createMemoryHistory({
      initialEntries: [route ?? (path === '*' || path === '$' ? '/' : path)],
    }),
  })

  const utils = render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ConfigProvider>,
  )
  // 异步返回：路由匹配在挂载后的微任务里落地（官方测试样例以 findBy 开头的同一事实），
  // await router.load() 把"初始地址已匹配"变成装配的出口契约——消费点 await 一次即可同步断言
  await router.load()
  return { queryClient, router, ...utils }
}

/**
 * 纯上下文包装（无路由表）：被测对象只挂需要 Router 上下文的组件树、用例自管
 * render 时用——给到 TanStack 的 Router 上下文，形态对应旧 MemoryRouter 裸包。
 * 缺省地址 '/' 可经 initialEntry 指定；children 原样渲染（RouterContextProvider 是
 * 官方的 "provider + children" 形态，RouterProvider 只渲染路由树、不收 children）。
 */
export function TanStackTestRouter({
  children,
  initialEntry = '/',
}: {
  children: ReactNode
  initialEntry?: string
}) {
  const router = createRouter({
    routeTree: createRootRoute({ component: Outlet }).addChildren([]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  })
  return <RouterContextProvider router={router}>{children}</RouterContextProvider>
}
