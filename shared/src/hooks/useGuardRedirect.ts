import { useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'

/**
 * 响应式重定向（守卫判定 → 客户端跳转）的统一执行体：目标串变化时在 effect 里
 * navigate 一次，replace 口径与原 <Navigate replace> 一致。
 * web/portal 双端共用（L-x1 收编单点：此前两份本地副本逐字节相同）。
 *
 * 不用 <Navigate> 组件的原因是它的机制：去重基准为 props 对象身份，而守卫每次渲染
 * 都构造出新 props 对象——TanStack 的转场是异步的，pending 期间源匹配反复重渲染，
 * 每一帧都被当成"新一次跳转"重放，导航被无限重启（内存耗尽即其果）。官方对这类
 * effect 里的程序性跳转的既定口径是 useNavigate（Link 管用户点击，effect 管跳转），
 * 以稳定的目标串为依赖恰好把"同一目标只发一次"变成数据流保证。
 *
 * target 为 null 表示当前判定不要求跳转（判定回 pass 后本 effect 不再触发）。
 */
export function useGuardRedirect(target: string | null): void {
  const navigate = useNavigate()
  useEffect(() => {
    if (target) void navigate({ to: target, replace: true })
  }, [target, navigate])
}
