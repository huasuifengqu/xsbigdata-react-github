import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'

import { MessageBridge } from '@shared/components/MessageBridge'

import { usePortalAuth } from '../stores/auth'

/**
 * 门户页面级测试统一装配(范式同 web/src/test/ui.tsx):
 * - zhCN locale 与生产主题同口径(antd 空态等文案判据依赖它);
 * - MessageBridge 绑定 toast 桥(页面的 toast 文案可被 screen 断言);
 * - MemoryRouter + QueryClient(retry 关闭:错误态当拍即落,不等重试退避);
 * - zustand store 是模块级单例:每个用例从未就绪匿名态起步,防前例残影。
 */
export function renderPage(
  ui: ReactElement,
  opts?: { entries?: (string | { pathname: string; state?: unknown })[] },
) {
  usePortalAuth.setState({ user: null, ready: false, unreadMessages: 0 })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={opts?.entries ?? ['/']}>
            <MessageBridge />
            {ui}
          </MemoryRouter>
        </QueryClientProvider>
      </AntdApp>
    </ConfigProvider>,
  )
}
