import type { ReactNode } from 'react'
import { useAuthStore } from '../stores/auth'

/**
 * 按钮级权限容器:
 * <Can permission="user:add"><Button>…</Button></Can>
 * 无权限码时渲染 null;me 未加载时也渲染 null(权限判定不可信时宁可不显示)。
 * 直接订阅会话快照中的权限数组，权限更新后重新判定按钮是否可见。
 */
export function Can({ permission, children }: { permission: string; children: ReactNode }) {
  const permissions = useAuthStore((s) => s.me?.permissions)
  if (!permissions?.includes(permission)) return null
  return <>{children}</>
}
