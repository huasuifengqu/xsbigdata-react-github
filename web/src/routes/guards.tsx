import { firstNavPath } from '@shared/api/types'
import { LazySuspense, Splash } from '@shared/components/routePrimitives'
import { useGuardRedirect } from '@shared/hooks/useGuardRedirect'
import { Outlet, useLocation } from '@tanstack/react-router'
import { useEffect, type ReactNode } from 'react'

import { useAuthActions } from '../hooks/useAuthActions'
import { useAuthStore } from '../stores/auth'
import { loadWorkbench } from './lazy-pages'

// Splash/LazySuspense/RouteError 实现单点在 @shared/components/routePrimitives(R5-2 收编)
// RouteError 供 route-tree 作 errorComponent;LazySuspense/Splash 仅本文件内部使用,不再转出
export { RouteError } from '@shared/components/routePrimitives'

/** 路由根:统一懒加载 Suspense(实际页面由子路由渲染)。 */
export function AppRoot() {
  const authenticated = useAuthStore((s) => s.loaded && s.me !== null)
  const isWorkbench = useLocation({
    select: (location) => location.pathname === '/console/workbench',
  })
  useEffect(() => {
    if (authenticated && isWorkbench) {
      // 工作台与布局同时下载，正式渲染时由路由错误边界处理加载失败。
      void loadWorkbench().catch(() => {})
    }
  }, [authenticated, isWorkbench])
  return (
    <LazySuspense>
      <Outlet />
    </LazySuspense>
  )
}

/**
 * 登录守卫:启动时探测一次 /api/auth/me(loaded 标记)。
 * 探测中渲染 Splash;未登录跳 /login(带 redirect);已登录渲染 Outlet。
 * 跳转经 useGuardRedirect(effect 内按稳定目标串落位):TanStack 转场异步窗口内守卫
 * 每帧重渲染,组件式 <Navigate> 以 props 对象身份为去重基准会被无限重启;等待窗口
 * 渲染 null——受保护内容一帧都不落进未登录的渲染面(与旧 <Navigate> 渲染 null 同形)。
 */
export function RequireAuth() {
  const me = useAuthStore((s) => s.me)
  const loaded = useAuthStore((s) => s.loaded)
  const { probe } = useAuthActions()
  const location = useLocation()

  useEffect(() => {
    if (!loaded) {
      probe().catch(() => {
        // 非网络类失败已由拦截器处置;此处仅保证 loaded 标记不被卡死(probe 统一收口)
      })
    }
  }, [loaded, probe])

  // redirect 组装用原始查询串 searchStr(带"?"前缀,空查询为空串)——TanStack 的
  // location.search 是解析后的对象,不能直接拼 URL
  // 两个收手条件:①已在登录页——转场窗口里旧匹配会带着新地址(/login)重渲染,目标串
  // 又嵌着当前地址,再跳就是把 /login 跳向自己,redirect 参数逐层套娃无限自跳;
  // ②探测未就绪(loaded=false)——此刻 me 恒为 null,已登录用户深链受保护页会先被拉去
  // /login、就绪后再被 IfAuthedToHome 甩回首页,白白丢掉 redirect 参数;未就绪窗口
  // 渲染 Splash 不跳,就绪后的判定才是可信判定
  const loginTarget =
    !loaded || me || location.pathname === '/login'
      ? null
      : `/login?redirect=${encodeURIComponent(location.pathname + location.searchStr)}`
  useGuardRedirect(loginTarget)

  if (!loaded) return <Splash />
  if (!me) return null
  return <Outlet />
}

/** 已登录用户访问登录页时直接回首页(跳转经 useGuardRedirect,等待窗口渲染 null)。 */
export function IfAuthedToHome({ children }: { children: ReactNode }) {
  const me = useAuthStore((s) => s.me)
  const loaded = useAuthStore((s) => s.loaded)
  const { probe } = useAuthActions()

  useEffect(() => {
    if (!loaded) probe().catch(() => {})
  }, [loaded, probe])

  useGuardRedirect(me ? '/' : null)
  if (!loaded) return <Splash />
  if (me) return null
  return <>{children}</>
}

/** 首页重定向:登录后默认落地"第一个可见菜单页";无可见菜单落 404(避免登录死循环)。
 * 两种落点折算成单一目标串喂给 useGuardRedirect,机制与守卫同源。 */
export function HomeRedirect() {
  const navItems = useAuthStore((s) => s.navItems)
  const target = firstNavPath(navItems) ?? '/404'
  useGuardRedirect(target)
  return null
}

/** 权限码守卫:无权限落 404——与侧栏"未授权菜单不渲染"保持一致,直链不暴露页面存在性。
 * 订阅 permissions 数组(动作函数引用恒定,订阅它不会在 me 变化时重渲染)。
 * 跳转经 useGuardRedirect(effect 落位),等待窗口渲染 null、不渲染子路由。 */
export function RequirePermission({ permission }: { permission: string }) {
  const permissions = useAuthStore((s) => s.me?.permissions)
  const allowed = permissions?.includes(permission) ?? false
  useGuardRedirect(allowed ? null : '/404')
  if (!allowed) return null
  return <Outlet />
}
