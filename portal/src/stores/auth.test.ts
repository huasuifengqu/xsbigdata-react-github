import { beforeEach, describe, expect, it } from 'vitest'

import { usePortalAuth, type PortalAuthSnapshot } from './auth'

/**
 * 门户会话状态机判据:cookie 会话在服务端,store 仅是内存镜像——
 * applyState 写入完整快照并标记 ready；未读数有独立写入口。reset 只清登录态与未读数、
 * 不回退 ready("已探测"是既成事实,登出走整页跳转,内存态随页面销毁)。
 */

const snapshot: PortalAuthSnapshot = {
  user: { id: 7, loginName: 'portal-user', customerName: null, level: 'Personal' },
  unreadMessages: 3,
}

beforeEach(() => {
  usePortalAuth.setState({ user: null, ready: false, unreadMessages: 0 })
})

describe('usePortalAuth 会话状态机', () => {
  it('初始为未就绪的匿名态', () => {
    const s = usePortalAuth.getState()
    expect(s.user).toBeNull()
    expect(s.ready).toBe(false)
    expect(s.unreadMessages).toBe(0)
  })

  it('applyState 落完整快照并标记 ready', () => {
    usePortalAuth.getState().applyState(snapshot)
    const s = usePortalAuth.getState()
    expect(s.ready).toBe(true)
    expect(s.user).toEqual(snapshot.user)
    expect(s.unreadMessages).toBe(3)
  })

  it('匿名快照落 user=null,但不回退 ready(探测完成是既成事实)', () => {
    usePortalAuth.getState().applyState({ user: null, unreadMessages: 0 })
    const s = usePortalAuth.getState()
    expect(s.user).toBeNull()
    expect(s.ready).toBe(true)
  })

  it('reset 清空登录态与未读数,内存镜像不留残影', () => {
    usePortalAuth.getState().applyState(snapshot)
    usePortalAuth.getState().reset()
    const s = usePortalAuth.getState()
    expect(s.user).toBeNull()
    expect(s.unreadMessages).toBe(0)
  })

  it('会话用户与传入对象隔离', () => {
    const user = { id: 7, loginName: 'portal-user', customerName: null, level: 'Personal' as const }
    usePortalAuth.getState().applyState({ user, unreadMessages: 3 })
    const old = usePortalAuth.getState()
    expect(user.loginName).toBe('portal-user')

    user.loginName = 'modified'
    expect(old.user?.loginName).toBe('portal-user')

    old.applyState({ user, unreadMessages: 3 })
    expect(usePortalAuth.getState().user?.loginName).toBe('modified')
    expect(old.user?.loginName).toBe('portal-user')
  })

  it('刷新未读数时保留当前用户引用和就绪状态，旧快照保持原值', () => {
    usePortalAuth.getState().applyState(snapshot)
    const old = usePortalAuth.getState()

    old.setUnreadMessages(5)

    const current = usePortalAuth.getState()
    expect(current).not.toBe(old)
    expect(current.user).toBe(old.user)
    expect(current.ready).toBe(old.ready)
    expect(current.unreadMessages).toBe(5)
    expect(old.unreadMessages).toBe(3)
  })
})
