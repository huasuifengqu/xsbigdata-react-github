import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuthStore } from '../stores/auth'
import { useAuthActions } from './useAuthActions'

/**
 * 认证 IO 编排 hook 直测(R4-1):probe 双态落库、login 的 CSRF 重签编排、
 * logout 的整页跳转语义与 finally 兜底、setup/switchBase 的 IO 链。
 * authApi 与 sessionRedirect 桩替;jsdom 无法观察 location 整页导航,相关链路
 * 以 api 调用为断言面(整页刷新语义由浏览器承担)。
 */

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  login: vi.fn(),
  twoFactorVerify: vi.fn(),
  logout: vi.fn(),
  setup: vi.fn(),
  switchBase: vi.fn(),
  ensureCsrfToken: vi.fn(),
  redirectToLogin: vi.fn(),
}))

vi.mock('../api/auth', () => ({
  authApi: {
    me: mocks.me,
    login: mocks.login,
    twoFactorVerify: mocks.twoFactorVerify,
    logout: mocks.logout,
    setup: mocks.setup,
    switchBase: mocks.switchBase,
  },
}))

vi.mock('@shared/api/http', () => ({
  ensureCsrfToken: mocks.ensureCsrfToken,
}))

vi.mock('@shared/effects/sessionRedirect', () => ({
  redirectToLogin: mocks.redirectToLogin,
}))

const ME = {
  user: { id: 1, username: 'admin', displayName: '管理员', roles: ['超级管理员'] },
  permissions: ['user:list'],
  menus: [],
  scope: { scopeAll: true, bases: [], currentBaseId: null },
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ me: null, loaded: false, businessBlocked: false, navItems: [] })
})

describe('useAuthActions:probe', () => {
  it('探测成功:会话落库且 loaded 置位', async () => {
    mocks.me.mockResolvedValueOnce(ME)
    const { result } = renderHook(() => useAuthActions())

    await act(() => result.current.probe())

    expect(useAuthStore.getState().me?.user.username).toBe('admin')
    expect(useAuthStore.getState().loaded).toBe(true)
  })

  it('探测失败(含 401):置空会话并放行登录页,不伪装成永久转圈', async () => {
    mocks.me.mockRejectedValueOnce(new Error('401'))
    const { result } = renderHook(() => useAuthActions())

    await act(() => result.current.probe())

    expect(useAuthStore.getState().me).toBeNull()
    expect(useAuthStore.getState().loaded).toBe(true)
    expect(useAuthStore.getState().navItems).toEqual([])
  })
})

describe('useAuthActions:login', () => {
  it('直登收口:重签 CSRF 后用响应 me 落会话,不再往返 /me', async () => {
    mocks.login.mockResolvedValueOnce({
      me: ME,
      requiresTwoFactor: false,
      twoFactorTicket: null,
    })
    mocks.ensureCsrfToken.mockResolvedValueOnce(undefined)
    const { result } = renderHook(() => useAuthActions())

    const outcome = await act(() => result.current.login('admin', 'Pass#12345'))

    expect(mocks.login).toHaveBeenCalledWith('admin', 'Pass#12345', undefined)
    expect(mocks.ensureCsrfToken).toHaveBeenCalledOnce()
    expect(useAuthStore.getState().me?.user.displayName).toBe('管理员')
    expect(mocks.me).not.toHaveBeenCalled()
    expect(outcome).toEqual({ kind: 'done' })
  })

  it('渐进验证码凭据随登录透传', async () => {
    mocks.login.mockResolvedValueOnce({
      me: ME,
      requiresTwoFactor: false,
      twoFactorTicket: null,
    })
    mocks.ensureCsrfToken.mockResolvedValueOnce(undefined)
    const { result } = renderHook(() => useAuthActions())

    await act(() => result.current.login('admin', 'Pass#12345', 'pow-payload-1'))

    expect(mocks.login).toHaveBeenCalledWith('admin', 'Pass#12345', 'pow-payload-1')
  })

  it('requiresTwoFactor:只把票据交还页面,不重签 CSRF 不落会话(登录未成立)', async () => {
    mocks.login.mockResolvedValueOnce({
      me: null,
      requiresTwoFactor: true,
      twoFactorTicket: 'ticket-1',
    })
    const { result } = renderHook(() => useAuthActions())

    const outcome = await act(() => result.current.login('admin', 'Pass#12345'))

    expect(outcome).toEqual({ kind: 'two-factor', ticket: 'ticket-1' })
    expect(mocks.ensureCsrfToken).not.toHaveBeenCalled()
    expect(useAuthStore.getState().me).toBeNull()
    expect(useAuthStore.getState().loaded).toBe(false)
  })
})

describe('useAuthActions:twoFactorVerify', () => {
  it('收码成功:重签 CSRF 后用响应 me 落会话', async () => {
    mocks.twoFactorVerify.mockResolvedValueOnce({
      me: ME,
      requiresTwoFactor: false,
      twoFactorTicket: null,
    })
    mocks.ensureCsrfToken.mockResolvedValueOnce(undefined)
    const { result } = renderHook(() => useAuthActions())

    await act(() => result.current.twoFactorVerify('ticket-1', '654321'))

    expect(mocks.twoFactorVerify).toHaveBeenCalledWith('ticket-1', '654321')
    expect(mocks.ensureCsrfToken).toHaveBeenCalledOnce()
    expect(useAuthStore.getState().me?.user.username).toBe('admin')
    expect(useAuthStore.getState().loaded).toBe(true)
  })

  it('收码失败:错误向上抛给页面(会话不落库)', async () => {
    mocks.twoFactorVerify.mockRejectedValueOnce(new Error('动态码不正确'))
    const { result } = renderHook(() => useAuthActions())

    await act(async () => {
      await expect(result.current.twoFactorVerify('ticket-1', '000000')).rejects.toThrow(
        '动态码不正确',
      )
    })
    expect(mocks.ensureCsrfToken).not.toHaveBeenCalled()
    expect(useAuthStore.getState().me).toBeNull()
  })
})

describe('useAuthActions:logout', () => {
  it('按当前路径交还整页跳转,豁免登录/初始化前缀', async () => {
    mocks.logout.mockResolvedValueOnce(undefined)
    const { result } = renderHook(() => useAuthActions())

    await act(() => result.current.logout())

    expect(mocks.logout).toHaveBeenCalled()
    await waitFor(() => expect(mocks.redirectToLogin).toHaveBeenCalled())
    expect(mocks.redirectToLogin).toHaveBeenCalledWith({
      currentPath: '/',
      exemptPrefixes: [],
    })
  })

  it('登出接口失败也照样跳转(finally 兜底,错误向上抛给调用方)', async () => {
    mocks.logout.mockRejectedValueOnce(new Error('boom'))
    const { result } = renderHook(() => useAuthActions())

    await act(async () => {
      await expect(result.current.logout()).rejects.toThrow('boom')
    })

    expect(mocks.redirectToLogin).toHaveBeenCalled()
  })
})

describe('useAuthActions:setup 与 switchBase', () => {
  it('初始化密码后重签 CSRF 并整页进站(以 IO 链为断言面)', async () => {
    mocks.setup.mockResolvedValueOnce(undefined)
    mocks.ensureCsrfToken.mockResolvedValueOnce(undefined)
    const { result } = renderHook(() => useAuthActions())

    await act(() => result.current.setup('Init#12345'))

    expect(mocks.setup).toHaveBeenCalledWith('Init#12345')
    expect(mocks.ensureCsrfToken).toHaveBeenCalled()
  })

  it('切基地:按基地 id 提交(整页刷新由浏览器承担)', async () => {
    mocks.switchBase.mockResolvedValueOnce(undefined)
    const { result } = renderHook(() => useAuthActions())

    await act(() => result.current.switchBase(7))

    expect(mocks.switchBase).toHaveBeenCalledWith(7)
  })
})
