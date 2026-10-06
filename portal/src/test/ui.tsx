import { MessageBridge } from '@shared/components/MessageBridge'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import type { ReactElement } from 'react'

import { usePortalAuth } from '../stores/auth'

import { TanStackTestRouter } from './renderWithRouter'

/**
 * 门户页面级测试统一装配(范式同 web/src/test/ui.tsx):
 * - zhCN locale 与生产主题同口径(antd 空态等文案判据依赖它);
 * - MessageBridge 绑定 toast 桥(页面的 toast 文案可被 screen 断言);
 * - TanStackTestRouter 纯上下文包装(无路由表)给到 Router 上下文,形态对应旧
 *   MemoryRouter 裸包——消费 navigate/Link 的页面靠它兜底;需要真实路由表/地址
 *   导航/跳转落点断言的装配走 renderWithRouter;entry 指定初始地址(读
 *   useLocation().pathname 分流的页面用);
 * - QueryClient(retry 关闭:错误态当拍即落,不等重试退避);
 * - zustand store 是模块级单例:每个用例从未就绪匿名态起步,防前例残影。
 */
export function renderPage(ui: ReactElement, opts?: { entry?: string }) {
  usePortalAuth.setState({ user: null, ready: false, unreadMessages: 0 })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <QueryClientProvider client={client}>
          <TanStackTestRouter initialEntry={opts?.entry ?? '/'}>
            <MessageBridge />
            {ui}
          </TanStackTestRouter>
        </QueryClientProvider>
      </AntdApp>
    </ConfigProvider>,
  )
}
