// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { redirectToLogin, safeRedirect } from './sessionRedirect'

/**
 * 会话失效跳转单点(R4-1)与登录回跳白名单(开放重定向加固)。
 * 白名单矩阵是安全契约:非法形态全部回落 null,由调用方兜底首个可见菜单页/首页。
 */

describe('safeRedirect', () => {
  it.each([
    ['/nyzy/system/user', '/nyzy/system/user'],
    ['/user?id=7&tab=base', '/user?id=7&tab=base'],
  ])('站内绝对路径放行:%s', (raw, expected) => {
    expect(safeRedirect(raw)).toBe(expected)
  })

  it.each([
    ['//evil.com'],
    ['///evil.com'],
    ['\\evil.com'],
    ['https://evil.com'],
    ['http:/evil.com'],
    [''],
    [null],
    [undefined],
  ])('外域与变形形态回落 null:%s', (raw) => {
    expect(safeRedirect(raw as string | null | undefined)).toBeNull()
  })
})

describe('redirectToLogin', () => {
  const assign = vi.fn()

  beforeEach(() => {
    assign.mockReset()
    vi.stubGlobal('location', { assign })
    return () => vi.unstubAllGlobals()
  })

  it('整页跳 /login 并带编码后的回跳地址与会话失效原因标记', () => {
    redirectToLogin({ currentPath: '/nyzy/system/user', search: '?tab=1', exemptPrefixes: [] })
    expect(assign).toHaveBeenCalledOnce()
    expect(assign).toHaveBeenCalledWith(
      `/login?redirect=${encodeURIComponent('/nyzy/system/user?tab=1')}&reason=expired`,
    )
  })

  it('豁免前缀命中时不再跳转(登录页自身 401 防循环)', () => {
    redirectToLogin({ currentPath: '/login', exemptPrefixes: ['/login', '/setup'] })
    redirectToLogin({ currentPath: '/setup', exemptPrefixes: ['/login', '/setup'] })
    expect(assign).not.toHaveBeenCalled()
  })

  it('无 search 时只拼 redirect 与 reason 两个参数', () => {
    redirectToLogin({ currentPath: '/workbench', exemptPrefixes: [] })
    expect(assign).toHaveBeenCalledWith(
      `/login?redirect=${encodeURIComponent('/workbench')}&reason=expired`,
    )
  })
})
