import { LazySuspense, Splash } from '@shared/components/routePrimitives'
import { useGuardRedirect } from '@shared/hooks/useGuardRedirect'
import { Outlet, useLocation } from '@tanstack/react-router'
import { Alert, Button } from 'antd'
import { useEffect, useState, type ReactNode } from 'react'

import { usePortalAuthActions } from '../hooks/usePortalAuthActions'
import { usePortalAuth } from '../stores/auth'

// Splash/LazySuspense/RouteError 实现单点在 @shared/components/routePrimitives(R5-2 收编)
// RouteError 供 route-tree 作 errorComponent;LazySuspense/Splash 仅本文件内部使用,不再转出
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

/**
 * 门户整体登录后可见:未登录一律引到 /login?redirect=…。
 * 跳转经 useGuardRedirect(effect 内按稳定目标串落位):TanStack 转场异步窗口内守卫
 * 每帧重渲染,组件式 <Navigate> 以 props 对象身份为去重基准会被无限重启;等待窗口
 * 渲染 null——受保护内容一帧都不落进未登录的渲染面(与旧 <Navigate> 渲染 null 同形)。
 */
export function RequirePortalAuth() {
  const gate = usePortalAuthGate()
  const location = useLocation()

  // 目标串折叠 ready 条件:探测未就绪时 user 恒为 null,若按"!user 就跳"判定,等待
  // 窗口(Splash)就会先把人拉去 /login——已登录用户到站后被登录页守卫
  // IfPortalAuthedToHome 再甩回首页,兜一圈(联调实测)。旧 <Navigate> 只在 ready 后
  // 的 !user 分支渲染,等待窗没有跳转语义,effect 化后必须显式保留。
  // redirect 组装用原始查询串 searchStr(带"?"前缀,空查询为空串)——TanStack 的
  // location.search 是解析后的对象,不能直接拼 URL。
  // 已在 login/register 公开页时判定必须收手:转场窗口里旧匹配会带着新地址重渲染,
  // 目标串又嵌着当前地址,再跳就是把登录/注册页跳向登录页——redirect 参数逐层套娃
  // 无限自跳(1b 在管理端登录页实测的 Maximum update depth exceeded 同源坑)。
  const loginTarget =
    gate.ready && !gate.user && location.pathname !== '/login' && location.pathname !== '/register'
      ? `/login?redirect=${encodeURIComponent(location.pathname + location.searchStr)}`
      : null
  useGuardRedirect(loginTarget)

  if (!gate.ready) {
    if (gate.failed) return <StateLoadFailed onRetry={gate.retry} />
    return <Splash />
  }
  if (!gate.user) return null
  return (
    <LazySuspense>
      <Outlet />
    </LazySuspense>
  )
}

/** 已登录访问 login/register 直接回首页(跳转经 useGuardRedirect,等待窗口渲染 null;
 * user 随 ready 原子落地,未就绪窗口 target 恒 null,不会提前跳)。 */
export function IfPortalAuthedToHome({ children }: { children: ReactNode }) {
  const gate = usePortalAuthGate()

  useGuardRedirect(gate.ready && gate.user ? '/' : null)
  if (!gate.ready) {
    if (gate.failed) return <StateLoadFailed onRetry={gate.retry} />
    return <Splash />
  }
  if (gate.user) return null
  return <LazySuspense>{children}</LazySuspense>
}
