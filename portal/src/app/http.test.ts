import { ApiError } from '@shared/api/http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  clearXsrfCookie,
  envelopeOk,
  jsonResponse,
  nthCall,
  setXsrfCookie,
  stubFetch,
  stubLocation,
} from '../test/http-stub'

import { http } from './http'

/**
 * 门户 fetch 实例的管线行为判据:门户只负责注入会话失效口径
 * (除登录/注册页外整页跳 /login 并带回跳地址),信封解包/CSRF 双提交沿用 shared 工厂,
 * 此处按门户实例整体验证,防装配点被拆坏。
 */

beforeEach(() => {
  clearXsrfCookie()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('门户 http 实例', () => {
  it('成功读解包信封 data', async () => {
    stubFetch([{ method: 'GET', url: '/api/portal/probe', respond: () => envelopeOk({ ok: 1 }) }])
    await expect(http.get('/api/portal/probe')).resolves.toEqual({ ok: 1 })
  })

  it('写请求注入 X-XSRF-TOKEN 双提交头(cookie 令牌原样回传)', async () => {
    setXsrfCookie('tok-9')
    const fetchMock = stubFetch([
      { method: 'POST', url: '/api/portal/probe', respond: () => envelopeOk(null) },
    ])
    await http.post('/api/portal/probe', {})

    const { init } = nthCall(fetchMock, 0)
    expect((init.headers as Headers).get('X-XSRF-TOKEN')).toBe('tok-9')
  })

  it('401 触发门户会话失效口径:整页跳 /login 并带编码回跳地址', async () => {
    const assign = stubLocation('/supply/7', '?tab=1')
    stubFetch([{ method: 'GET', url: '/api/portal/probe', respond: () => jsonResponse(401) }])

    const err = await http.get('/api/portal/probe').catch((e: unknown) => e)

    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(401)
    expect(assign).toHaveBeenCalledWith(
      `/login?redirect=${encodeURIComponent('/supply/7?tab=1')}&reason=expired`,
    )
  })

  it('登录页自身 401 不再跳转(豁免前缀防循环)', async () => {
    const assign = stubLocation('/login')
    stubFetch([{ method: 'GET', url: '/api/portal/probe', respond: () => jsonResponse(401) }])

    await expect(http.get('/api/portal/probe')).rejects.toBeInstanceOf(ApiError)
    expect(assign).not.toHaveBeenCalled()
  })

  it('403 且无服务端文案:给权限口径文案且不触发跳转', async () => {
    const assign = stubLocation('/me')
    stubFetch([{ method: 'GET', url: '/api/portal/probe', respond: () => jsonResponse(403) }])

    const err = await http.get('/api/portal/probe').catch((e: unknown) => e)

    expect((err as ApiError).status).toBe(403)
    expect((err as ApiError).message).toBe('无权限访问该内容,如有疑问请联系管理员')
    expect(assign).not.toHaveBeenCalled()
  })
})
