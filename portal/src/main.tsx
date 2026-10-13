import { createXsQueryClient } from '@shared/api/queryClient'
import { preloadGuardChunks } from '@shared/api/schemas-loader'

import { QueryClientProvider } from '@tanstack/react-query'

import { RouterProvider } from '@tanstack/react-router'

import { StrictMode } from 'react'

import { createRoot } from 'react-dom/client'

import { ErrorBoundary } from './components/ErrorBoundary'

import { router } from './routes/route-tree'

import { PortalTheme } from './theme'

import './styles/global.css'

// QueryClient 装配单点在 @shared/api/queryClient,默认配置与管理端同口径
const queryClient = createXsQueryClient()

// 契约守卫 chunk 预热(R8-2,分端 L-p1):门户只预热 common + portal 两域,与首个
// API 请求并行装载,校核点不串行加跳
preloadGuardChunks(['common', 'portal'])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <PortalTheme>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </PortalTheme>
    </ErrorBoundary>
  </StrictMode>,
)
