import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearXsrfCookie, envelopeOk } from '../test/http-stub'
import { usePortalAuth } from '../stores/auth'
import { IfPortalAuthedToHome, RequirePortalAuth } from './guards'

/**
 * 门户路由守卫判据(按用户可见结果断言,不看内部跳转函数):
 * - 未登录访问受保护路由 → 落登录页并携带当前地址回跳;
 * - 已登录访问登录/注册 → 直接回首页;
 * - state 探测中整屏等待,探测失败给兜底文案与重试出路(不再无限 Splash)。
 * fetch 全程桩掉,探测走 /auth/state 真管线。
 */

const SESSION_USER = { id: 7, loginName: 'portal-user', customerName: null, level: 'Personal' }
const AUTHED_STATE = { authenticated: true, user: SESSION_USER, unreadMessages: 1 }
const ANON_STATE = { authenticated: false, user: null, unreadMessages: 0 }

/** 登录页替身:透出回跳参数,供守卫的 redirect 判据断言。 */
function LoginProbe() {
  const [params] = useSearchParams()
  return <div>登录页(回跳:{params.get('redirect') ?? '无'})</div>
}

function renderProtected(initial = '/my/supply') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        <Route element={<RequirePortalAuth />}>
          <Route path="/my/supply" element={<div>受保护内容</div>} />
        </Route>
        <Route path="/login" element={<LoginProbe />} />
      </Routes>
    </MemoryRouter>,
  )
}

function renderAuthedLoginPage() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route
          path="/login"
          element={
            <IfPortalAuthedToHome>
              <div>登录表单</div>
            </IfPortalAuthedToHome>
          }
        />
        <Route path="/" element={<div>门户首页</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  clearXsrfCookie()
  // zustand store 是模块级单例:每个用例从未就绪匿名态起步,防前例残影
  usePortalAuth.setState({ user: null, ready: false, unreadMessages: 0 })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('RequirePortalAuth', () => {
  it('未登录访问受保护路由:落登录页并携带当前地址回跳', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => envelopeOk(ANON_STATE)),
    )
    renderProtected()

    expect(await screen.findByText('登录页(回跳:/my/supply)')).toBeTruthy()
    expect(screen.queryByText('受保护内容')).toBeNull()
  })

  it('已登录:受保护内容正常渲染', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => envelopeOk(AUTHED_STATE)),
    )
    renderProtected()

    expect(await screen.findByText('受保护内容')).toBeTruthy()
  })

  it('state 探测中:整屏等待,不渲染受保护内容也不引到登录页', async () => {
    // 探测应答延迟落地:渲染后同一拍内仍是探测中态;短延迟让探测自然收尾,
    // 不留悬挂的单飞 promise 污染后续用例
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 15))
        return envelopeOk(ANON_STATE)
      }),
    )
    renderProtected()

    expect(screen.queryByText('受保护内容')).toBeNull()
    expect(screen.queryByText(/登录页/)).toBeNull()

    expect(await screen.findByText(/登录页/)).toBeTruthy()
  })

  it('state 探测失败:整屏兜底文案与重试出路,重试成功后恢复渲染', async () => {
    const fetchMock = vi.fn()
    fetchMock.mockRejectedValue(new TypeError('网络断开'))
    vi.stubGlobal('fetch', fetchMock)
    renderProtected()
    expect(await screen.findByText('页面状态加载失败,请检查网络后重试')).toBeTruthy()

    fetchMock.mockImplementation(async () => envelopeOk(AUTHED_STATE))
    // antd 对两字按钮文案自动插空格(“重 试”),按可容忍空格的名称匹配
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }))
    expect(await screen.findByText('受保护内容')).toBeTruthy()
  })
})

describe('IfPortalAuthedToHome', () => {
  it('已登录访问登录页:直接回首页', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => envelopeOk(AUTHED_STATE)),
    )
    renderAuthedLoginPage()

    expect(await screen.findByText('门户首页')).toBeTruthy()
    expect(screen.queryByText('登录表单')).toBeNull()
  })

  it('未登录访问登录页:正常渲染登录表单', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => envelopeOk(ANON_STATE)),
    )
    renderAuthedLoginPage()

    expect(await screen.findByText('登录表单')).toBeTruthy()
  })
})
