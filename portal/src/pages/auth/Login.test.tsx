import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AUTHED_STATE, CHALLENGE, SESSION_USER } from '../../test/payloads'
import {
  clearXsrfCookie,
  envelopeOk,
  jsonResponse,
  stubFetch,
  type FetchMock,
} from '../../test/http-stub'
import { renderPage } from '../../test/ui'
import { LoginPage } from './Login'

/**
 * 门户登录页判据:
 * - 验证码经 react-query 加载(点击刷新 = invalidate,网络面可见);
 * - 校验不过不发请求;验证码未加载时提交被拦并给指引文案;
 * - 提交载荷(验证码挑战 id 一并携带);401 服务端文案就地呈现;
 * - 登录成功按 redirect 参数回跳;注册回执提示经 location.state 透出。
 * fetch 全程桩替,零真实网络。
 */

/** 统计「方法 + 精确 URL」的调用次数。 */
function countMethodUrl(mock: FetchMock, method: string, url: string): number {
  return mock.mock.calls.filter(
    (c) => String(c[0] ?? '') === url && String(c[1]?.method ?? 'GET').toUpperCase() === method,
  ).length
}

function stubLoginRoutes(loginRespond?: () => Response, captchaRespond?: () => Response) {
  return stubFetch([
    {
      method: 'GET',
      url: '/api/portal/auth/captcha',
      respond: captchaRespond ?? (() => envelopeOk(CHALLENGE)),
    },
    {
      method: 'POST',
      url: '/api/portal/auth/login',
      respond: loginRespond ?? (() => envelopeOk(SESSION_USER)),
    },
    { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
  ])
}

/** 登录页路由壳:/supply 探针承接 redirect 回跳落点。 */
function renderLogin(opts?: { redirect?: string; state?: { registered?: boolean } }) {
  const entry: string | { pathname: string; state: { registered?: boolean } } = opts?.state
    ? { pathname: '/login', state: opts.state }
    : `/login${opts?.redirect ? `?redirect=${opts.redirect}` : ''}`
  return renderPage(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/supply" element={<div>供需页探针</div>} />
      <Route path="/" element={<div>首页探针</div>} />
    </Routes>,
    { entries: [entry] },
  )
}

beforeEach(() => {
  clearXsrfCookie()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('登录页(LoginPage)', () => {
  it('验证码加载后以图片展示', async () => {
    stubLoginRoutes()
    renderLogin()

    const img = await screen.findByAltText('图形验证码')
    expect(img.getAttribute('src')).toBe(CHALLENGE.image)
  })

  it('校验不过不发请求:登录名/密码/验证码必填', async () => {
    const mock = stubLoginRoutes()
    renderLogin()

    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }))
    expect(await screen.findByText('请输入登录名')).toBeTruthy()
    expect(screen.getByText('请输入密码')).toBeTruthy()
    expect(screen.getByText('请输入验证码')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/login')).toBe(0)
  })

  it('登录成功:载荷带验证码挑战 id,并按 redirect 参数回跳', async () => {
    const mock = stubLoginRoutes()
    renderLogin({ redirect: '/supply' })
    await screen.findByAltText('图形验证码')

    const boxes = screen.getAllByRole('textbox')
    await userEvent.type(boxes[0] as HTMLElement, 'portal-user')
    await userEvent.type(
      document.querySelector('input[type="password"]') as HTMLElement,
      'Secret#123',
    )
    await userEvent.type(boxes[1] as HTMLElement, 'ab12')
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    await waitFor(() => expect(countMethodUrl(mock, 'POST', '/api/portal/auth/login')).toBe(1))
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/auth/login',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({
      loginName: 'portal-user',
      password: 'Secret#123',
      captchaId: 'cap-1',
      captchaCode: 'ab12',
    })
    expect(await screen.findByText('供需页探针')).toBeTruthy()
  })

  it('401:服务端文案就地呈现,且验证码自动刷新', async () => {
    const mock = stubLoginRoutes(() =>
      jsonResponse(401, { success: false, data: null, message: '登录名或密码不正确' }),
    )
    renderLogin({ redirect: '/supply' })
    await screen.findByAltText('图形验证码')

    const boxes = screen.getAllByRole('textbox')
    await userEvent.type(boxes[0] as HTMLElement, 'portal-user')
    await userEvent.type(
      document.querySelector('input[type="password"]') as HTMLElement,
      'wrong-password',
    )
    await userEvent.type(boxes[1] as HTMLElement, 'ab12')
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    expect(await screen.findByText('登录名或密码不正确')).toBeTruthy()
    await waitFor(() => expect(countMethodUrl(mock, 'GET', '/api/portal/auth/captcha')).toBe(2))
  })

  it('验证码加载失败:图位给重试文案,提交被拦且不发登录请求', async () => {
    const mock = stubLoginRoutes(undefined, () =>
      jsonResponse(500, { success: false, data: null, message: 'boom' }),
    )
    renderLogin()

    expect(await screen.findByText('加载失败,点击重试')).toBeTruthy()
    const boxes = screen.getAllByRole('textbox')
    await userEvent.type(boxes[0] as HTMLElement, 'portal-user')
    await userEvent.type(
      document.querySelector('input[type="password"]') as HTMLElement,
      'Secret#123',
    )
    await userEvent.type(boxes[1] as HTMLElement, 'ab12')
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    expect(await screen.findByText('验证码未加载,请点击验证码区域重试')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/login')).toBe(0)
  })

  it('注册已提交的回执提示经 location.state 透出', async () => {
    stubLoginRoutes()
    renderLogin({ state: { registered: true } })

    expect(await screen.findByText('注册已提交,等待管理员审核通过后即可登录')).toBeTruthy()
  })
})
