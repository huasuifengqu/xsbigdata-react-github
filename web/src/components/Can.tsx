import type { ReactNode } from 'react'
import { useAuthStore } from '../stores/auth'

/**
 * 按钮级权限容器:
 * <Can permission="user:add"><Button>…</Button></Can>
 * 无权限码时渲染 null;me 未加载时也渲染 null(权限判定不可信时宁可不显示)。
 * 订阅 permissions 数组本身(动作函数引用恒定,订阅它不会在 me 变化时触发重渲染)。
 */
export function Can({ permission, children }: { permission: string; children: ReactNode }) {
  const permissions = useAuthStore((s) => s.me?.permissions)
  if (!permissions?.includes(permission)) return null
  return <>{children}</>
}
