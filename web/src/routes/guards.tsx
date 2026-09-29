import { firstNavPath } from '@shared/api/types'
import { LazySuspense, Splash } from '@shared/components/routePrimitives'
import { useEffect, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuthActions } from '../hooks/useAuthActions'
import { useAuthStore } from '../stores/auth'

// Splash/LazySuspense/RouteError 实现单点在 @shared/components/routePrimitives(R5-2 收编)
// RouteError 供 routes/index 作 errorElement;LazySuspense/Splash 仅本文件内部使用,不再转出
export { RouteError } from '@shared/components/routePrimitives'

/** 路由根:统一懒加载 Suspense(实际页面由子路由渲染)。 */
export function AppRoot() {
  return (
    <LazySuspense>
      <Outlet />
    </LazySuspense>
  )
}

/**
 * 登录守卫:启动时探测一次 /api/auth/me(loaded 标记)。
 * 探测中渲染 Splash;未登录跳 /login(带 redirect);已登录渲染 Outlet。
 */
export function RequireAuth() {
  const me = useAuthStore((s) => s.me)
  const loaded = useAuthStore((s) => s.loaded)
  const { probe } = useAuthActions()
  const location = useLocation()

  useEffect(() => {
    if (!loaded) {
      probe().catch(() => {
        // 非网络类失败已由拦截器处置;此处仅保证 loaded 标记不被卡死(probe 内部 set)
      })
    }
  }, [loaded, probe])

  if (!loaded) return <Splash />
  if (!me) {
    const redirect = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?redirect=${redirect}`} replace />
  }
  return <Outlet />
}

/** 已登录用户访问登录页时直接回首页。 */
export function IfAuthedToHome({ children }: { children: ReactNode }) {
  const me = useAuthStore((s) => s.me)
  const loaded = useAuthStore((s) => s.loaded)
  const { probe } = useAuthActions()

  useEffect(() => {
    if (!loaded) probe().catch(() => {})
  }, [loaded, probe])

  if (!loaded) return <Splash />
  if (me) return <Navigate to="/" replace />
  return <>{children}</>
}

/** 首页重定向:登录后默认落地"第一个可见菜单页";无可见菜单落 404(避免登录死循环)。 */
export function HomeRedirect() {
  const navItems = useAuthStore((s) => s.navItems)
  const target = firstNavPath(navItems)
  if (!target) return <Navigate to="/404" replace />
  return <Navigate to={target} replace />
}

/** 权限码守卫:无权限落 404——与侧栏"未授权菜单不渲染"保持一致,直链不暴露页面存在性。
 * 订阅 permissions 数组(动作函数引用恒定,订阅它不会在 me 变化时重渲染)。 */
export function RequirePermission({ permission }: { permission: string }) {
  const permissions = useAuthStore((s) => s.me?.permissions)
  if (!permissions?.includes(permission)) return <Navigate to="/404" replace />
  return <Outlet />
}
