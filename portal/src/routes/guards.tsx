import { LazySuspense, Splash } from '@shared/components/routePrimitives'
import { Alert, Button } from 'antd'
import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { usePortalAuthActions } from '../hooks/usePortalAuthActions'
import { usePortalAuth } from '../stores/auth'

// Splash/LazySuspense/RouteError 实现单点在 @shared/components/routePrimitives(R5-2 收编)
// RouteError 供 routes/index 作 errorElement;LazySuspense/Splash 仅本文件内部使用,不再转出
export { RouteError } from '@shared/components/routePrimitives'

/**
 * 门禁共用 state 探测:未就绪时发起单飞,失败落"当轮失败"态。
 * attempt 只在手动重试时自增;失败标记带 attempt 戳,重试后旧戳自动失效,
 * 无需在 effect 内同步 setState。此前失败只会无限停在 Splash(loadState 单飞失败
 * 不缓存,但依赖不变 effect 不会重发)且产生 unhandled rejection。
 */
function usePortalAuthGate() {
  const user = usePortalAuth((s) => s.user)
  const ready = usePortalAuth((s) => s.ready)
  const { loadState } = usePortalAuthActions()
  const [attempt, setAttempt] = useState(0)
  const [failedAttempt, setFailedAttempt] = useState<number | null>(null)

  useEffect(() => {
    if (ready) return
    let alive = true
    loadState().catch(() => {
      if (alive) setFailedAttempt(attempt)
    })
    return () => {
      alive = false
    }
  }, [ready, loadState, attempt])

  return {
    user,
    ready,
    failed: failedAttempt === attempt,
    retry: () => setAttempt((n) => n + 1),
  }
}

/** state 探测失败的整屏兜底:明确文案 + 重试入口,替代无限 Splash。 */
function StateLoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
      }}
    >
      <Alert type="warning" title="页面状态加载失败,请检查网络后重试" />
      <Button type="primary" onClick={onRetry}>
        重试
      </Button>
    </div>
  )
}

/** 门户整体登录后可见:未登录一律引到 /login?redirect=…。 */
export function RequirePortalAuth() {
  const gate = usePortalAuthGate()
  const location = useLocation()

  if (!gate.ready) {
    if (gate.failed) return <StateLoadFailed onRetry={gate.retry} />
    return <Splash />
  }
  if (!gate.user) {
    const redirect = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?redirect=${redirect}`} replace />
  }
  return (
    <LazySuspense>
      <Outlet />
    </LazySuspense>
  )
}

/** 已登录访问 login/register 直接回首页。 */
export function IfPortalAuthedToHome({ children }: { children: ReactNode }) {
  const gate = usePortalAuthGate()

  if (!gate.ready) {
    if (gate.failed) return <StateLoadFailed onRetry={gate.retry} />
    return <Splash />
  }
  if (gate.user) return <Navigate to="/" replace />
  return <LazySuspense>{children}</LazySuspense>
}
