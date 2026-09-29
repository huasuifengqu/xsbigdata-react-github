import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@shared/api/http'

import {
  callCountByUrl,
  clearXsrfCookie,
  envelopeOk,
  nthCall,
  stubFetch,
  stubLocation,
} from '../test/http-stub'
import { usePortalAuth } from '../stores/auth'
import { usePortalAuthActions } from './usePortalAuthActions'

/**
 * 门户认证 IO 编排判据:state 探测单飞(并发导航共享一次网络)、失败不缓存、
 * 登录成功即重签 state、登出清态并整页回登录页。fetch 全程桩掉,只看网络面与
 * 用户可见结果,不断言模块内部变量。
 */

// as const:level 需以字面量并入会话契约的联合类型,object 字面量宽成 string 会失配
const SESSION_USER = {
  id: 7,
  loginName: 'portal-user',
  customerName: null,
  level: 'Personal',
} as const
const AUTHED_STATE = { authenticated: true, user: SESSION_USER, unreadMessages: 2 }
const ANON_STATE = { authenticated: false, user: null, unreadMessages: 0 }

beforeEach(() => {
  clearXsrfCookie()
  usePortalAuth.setState({ user: null, ready: false, unreadMessages: 0 })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('usePortalAuthActions', () => {
  it('loadState 并发触发只发一次网络(单飞共享同一次探测)', async () => {
    // 一次探测 = 1 次 CSRF 签发 + 1 次 state GET;并发第二发并入单飞,不再多出网络
    const fetchMock = stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
    ])
    const { result } = renderHook(() => usePortalAuthActions())
    await Promise.all([result.current.loadState(), result.current.loadState()])

    expect(callCountByUrl(fetchMock, '/api/portal/auth/state')).toBe(2)
    const s = usePortalAuth.getState()
    expect(s.ready).toBe(true)
    expect(s.user?.loginName).toBe('portal-user')
    expect(s.unreadMessages).toBe(2)
  })

  it('匿名 state 落 user=null 并标记 ready(探测完成)', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(ANON_STATE) },
    ])
    const { result } = renderHook(() => usePortalAuthActions())
    await result.current.loadState()

    const s = usePortalAuth.getState()
    expect(s.user).toBeNull()
    expect(s.ready).toBe(true)
  })

  it('state 探测失败不缓存:下一轮探测重发网络并成功', async () => {
    const fetchMock = vi.fn()
    fetchMock.mockRejectedValue(new TypeError('网络断开'))
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => usePortalAuthActions())

    await expect(result.current.loadState()).rejects.toBeInstanceOf(ApiError)
    const callsAfterFailure = fetchMock.mock.calls.length

    fetchMock.mockImplementation(async () => envelopeOk(AUTHED_STATE))
    await result.current.loadState()

    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFailure)
    expect(usePortalAuth.getState().ready).toBe(true)
  })

  it('login 提交登录体(含验证码)成功后重签 state 并落新会话', async () => {
    const fetchMock = stubFetch([
      { method: 'POST', url: '/api/portal/auth/login', respond: () => envelopeOk(SESSION_USER) },
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
    ])
    const { result } = renderHook(() => usePortalAuthActions())
    await result.current.login('portal-user', 'Secret#123', 'cap-1', 'ab3d')

    const { url, init } = nthCall(fetchMock, 0)
    expect(url).toBe('/api/portal/auth/login')
    expect(JSON.parse(String(init.body))).toEqual({
      loginName: 'portal-user',
      password: 'Secret#123',
      captchaId: 'cap-1',
      captchaCode: 'ab3d',
    })
    const s = usePortalAuth.getState()
    expect(s.ready).toBe(true)
    expect(s.user?.loginName).toBe('portal-user')
  })

  it('register 提交注册请求体并解包空载荷', async () => {
    const fetchMock = stubFetch([
      { method: 'POST', url: '/api/portal/auth/register', respond: () => envelopeOk(null) },
    ])
    const { result } = renderHook(() => usePortalAuthActions())
    // 注册只关心完成与否,hook 刻意不透出载荷(注册页无后续会话可用)
    await expect(
      result.current.register({
        loginName: 'new-user',
        password: 'Secret#123',
        captchaId: 'cap-1',
        captchaCode: 'ab3d',
        mobilePhone: '13800000000',
        level: 'Personal',
      }),
    ).resolves.toBeUndefined()

    const { url, init } = nthCall(fetchMock, 0)
    expect(url).toBe('/api/portal/auth/register')
    expect(JSON.parse(String(init.body))).toMatchObject({ loginName: 'new-user' })
  })

  it('logout 清空会话镜像并整页回登录页(带当前地址回跳)', () => {
    const assign = stubLocation('/my/supply')
    stubFetch([{ method: 'POST', url: '/api/portal/auth/logout', respond: () => envelopeOk(null) }])
    usePortalAuth.getState().applyState({ user: SESSION_USER, unreadMessages: 5 })
    const { result } = renderHook(() => usePortalAuthActions())

    result.current.logout()

    expect(usePortalAuth.getState().user).toBeNull()
    expect(usePortalAuth.getState().unreadMessages).toBe(0)
    expect(assign).toHaveBeenCalledWith(`/login?redirect=${encodeURIComponent('/my/supply')}`)
  })
})
