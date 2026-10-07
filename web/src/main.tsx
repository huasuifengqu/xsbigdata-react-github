import { createXsQueryClient } from '@shared/api/queryClient'
import { preloadGuardChunks } from '@shared/api/schemas-loader'

import { THEME_KEY } from '@shared/effects/themeStorage'

import { QueryClientProvider } from '@tanstack/react-query'

import { RouterProvider } from '@tanstack/react-router'

import 'dayjs/locale/zh-cn'

import dayjs from 'dayjs'

import { StrictMode } from 'react'

import { createRoot } from 'react-dom/client'

import { ErrorBoundary } from './components/ErrorBoundary'

import { router } from './routes/route-tree'

import { useThemeStore } from './stores/theme'

import { XsTheme } from './theme'

import './styles/global.css'

// antd DatePicker 日历中文化:仅 ConfigProvider locale 不够,必须全局切换 dayjs locale
dayjs.locale('zh-cn')

useThemeStore.getState().init()

// 主题跨标签页同步(storage 事件只在"其它标签页"触发)
window.addEventListener('storage', (e) => {
  if (e.key === THEME_KEY) useThemeStore.getState().syncFromStorage()
})

// QueryClient 装配单点在 @shared/api/queryClient(判据重试 + 全局默认同口径);
// 每调一次得一份全新实例,双 SPA 各持独立池
const queryClient = createXsQueryClient()

// 契约守卫 chunk 预热(R8-2,分端 L-p1):管理端只预热自家常驻域(common/审核/大屏),
// 与首个 API 请求并行装载,不再代拉门户域的守卫字节
preloadGuardChunks(['common', 'portal-admin', 'screen'])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <XsTheme>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </XsTheme>
    </ErrorBoundary>
  </StrictMode>,
)
