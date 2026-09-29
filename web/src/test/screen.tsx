import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'

import { ScreenLayout, ScreenTheme } from '@/pages/screen/ScreenLayout'
import { useAuthStore } from '@/stores/auth'

/**
 * 大屏页面冒烟装配(与生产路由 /screen/* 同构,test/ui.tsx 的大屏版):
 * - ScreenTheme 深色嵌套 + ScreenLayout 壳,子屏经 Outlet 挂载(与 routes/index.tsx 一致);
 * - zhCN locale 与 test/ui 同口径;QueryClient 关闭重试,错误态用例即时落定;
 * - path 直接给完整路由(如 /screen/industry/liangyou);
 * - industryFallback 供"非法产业码重定向回 /screen/industry"的落点断言。
 */
export function renderScreenPage(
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
  return render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <ScreenTheme>
            <Routes>
              <Route path="/screen" element={<ScreenLayout />}>
                <Route path="industry" element={opts?.industryFallback ?? element} />
                <Route path="industry/:type" element={element} />
                <Route path="power" element={element} />
                <Route path="device" element={element} />
              </Route>
            </Routes>
          </ScreenTheme>
        </MemoryRouter>
      </QueryClientProvider>
    </ConfigProvider>,
  )
}
