import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'

import { useAuthStore } from '@/stores/auth'

/**
 * 管理端页面级测试统一装配:
 * - zhCN locale 与生产 XsTheme 同口径(空态"暂无数据"等文案判据依赖它);
 * - MemoryRouter + QueryClientProvider 与 login/userAudit 范式一致;
 * - 经 auth store 注入权限码(Can 组件的消费面),每个用例互不串号。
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
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>
    </ConfigProvider>,
  )
}
