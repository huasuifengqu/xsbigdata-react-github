import { useAuthStore } from '@/stores/auth'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import type { ReactElement } from 'react'

import { TanStackTestRouter } from './renderWithRouter'

/**
 * 管理端页面级测试统一装配:
 * - zhCN locale 与生产 XsTheme 同口径(空态"暂无数据"等文案判据依赖它);
 * - 经 auth store 注入权限码(Can 组件的消费面),每个用例互不串号;
 * - TanStackTestRouter 纯上下文包装(无路由表)给到 Router 上下文,形态对应旧
 *   MemoryRouter 裸包——被测页面不消费路由钩子,这里只是环境兜底;需要真实
 *   路由表/地址导航的装配走 renderWithRouter / renderScreenPage。
 */
export function renderPage(ui: ReactElement, opts?: { permissions?: string[] }) {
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
        <TanStackTestRouter>{ui}</TanStackTestRouter>
      </QueryClientProvider>
    </ConfigProvider>,
  )
}
