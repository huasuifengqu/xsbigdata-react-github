import { create } from 'zustand'
import type { PortalSessionUser } from '@shared/api/contracts/guards/portal.guards'

/**
 * 门户登录态(纯状态,R4-1):cookie 会话(XS.Portal.Auth)在服务端,前端仅存内存镜像。
 * loadState 单飞(并发导航共享)与登录/注册/登出的 IO 编排归 portal/src/hooks/usePortalAuthActions。
 */

/** 与门户 /auth/state 响应同形的子集(user + 未读数)。 */
export interface PortalAuthSnapshot {
  readonly user: Readonly<PortalSessionUser> | null
  readonly unreadMessages: number
}

interface PortalAuthState extends PortalAuthSnapshot {
  readonly ready: boolean
  /** state 写入口(usePortalAuthActions 的 IO 编排落点)。 */
  applyState: (snapshot: PortalAuthSnapshot) => void
  setUnreadMessages: (unreadMessages: number) => void
  reset: () => void
}

export const usePortalAuth = create<PortalAuthState>((set) => ({
  user: null,
  ready: false,
  unreadMessages: 0,

  applyState: ({ user, unreadMessages }) => {
    set({
      user: user === null ? null : { ...user },
      unreadMessages,
      ready: true,
    })
  },

  setUnreadMessages: (unreadMessages) => set({ unreadMessages }),
  reset: () => set({ user: null, unreadMessages: 0 }),
}))
