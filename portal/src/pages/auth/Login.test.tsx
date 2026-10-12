import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearXsrfCookie, envelopeOk, jsonResponse, stubFetch } from '../../test/http-stub'
import { AUTHED_STATE, SESSION_USER } from '../../test/payloads'
import { renderWithRouter } from '../../test/renderWithRouter'

import { LoginPage } from './Login'

/**
 * 门户登录页判据(2026-10-04 起 ALTCHA 人机验证,强制):
 * - 人机验证控件常驻(AltchaField 以受控 stub 替代——真实 web component 依赖
 *   crypto.subtle 的 secure context,jsdom 不可用);
 * - 校验不过不发请求;验证未完成时提交被拦并给指引文案;
 * - 提交载荷携带 altcha payload;401 服务端文案就地呈现;
 * - 登录成功按 redirect 参数回跳;注册回执提示经 location.state 透出。
 * fetch 全程桩替,零真实网络(挑战由 widget 直连,不在 http 桩面内)。
 */

vi.mock('@shared/components/AltchaField', () => ({
  // 受控 stub:点击即视为 PoW 解出,onPayload 上抛 payload(与真实 widget 的
  // statechange→verified 语义对齐)
  AltchaField: ({ onPayload }: { onPayload: (payload: string | null) => void }) => (
    <button type="button" onClick={() => onPayload('pow-payload-1')}>
      模拟验证完成
    </button>
  ),
}))

/** 统计「方法 + 精确 URL」的调用次数。 */
function countMethodUrl(mock: ReturnType<typeof stubFetch>, method: string, url: string): number {
  return mock.mock.calls.filter(
    (c) => String(c[0] ?? '') === url && String(c[1]?.method ?? 'GET').toUpperCase() === method,
  ).length
}

function stubLoginRoutes(loginRespond?: () => Response) {
  return stubFetch([
    {
      method: 'POST',
      url: '/api/portal/auth/login',
      respond: loginRespond ?? (() => envelopeOk(SESSION_USER)),
    },
    { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
  ])
}

/** 登录页路由壳(renderWithRouter 即席树):/supply 探针承接 redirect 回跳落点。 */
function renderLogin(opts?: {
  redirect?: string
  reason?: string
  state?: { registered?: boolean }
}) {
  const params = new URLSearchParams()
  if (opts?.redirect) params.set('redirect', opts.redirect)
  if (opts?.reason) params.set('reason', opts.reason)
  const query = params.toString()
  return renderWithRouter(<LoginPage />, {
    path: '/login',
    route: `/login${query ? `?${query}` : ''}`,
    state: opts?.state,
    extra: [{ path: '/supply', element: <div>供需页探针</div> }],
  })
}

/** 填登录名/密码并(可选)完成人机验证。 */
async function fillCredentials(completeAltcha: boolean) {
  const boxes = screen.getAllByRole('textbox')
  await userEvent.type(boxes[0] as HTMLElement, 'portal-user')
  await userEvent.type(
    document.querySelector('input[type="password"]') as HTMLElement,
    'Secret#123',
  )
  if (completeAltcha) {
    await userEvent.click(screen.getByRole('button', { name: '模拟验证完成' }))
  }
}

beforeEach(() => {
  clearXsrfCookie()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('登录页(LoginPage)', () => {
  it('人机验证控件常驻渲染', async () => {
    stubLoginRoutes()
    await renderLogin()

    expect(await screen.findByText('人机验证')).toBeTruthy()
    expect(screen.getByRole('button', { name: '模拟验证完成' })).toBeTruthy()
  })

  it('校验不过不发请求:登录名/密码必填', async () => {
    const mock = stubLoginRoutes()
    await renderLogin()

    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }))
    expect(await screen.findByText('请输入登录名')).toBeTruthy()
    expect(screen.getByText('请输入密码')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/login')).toBe(0)
  })

  it('验证未完成:提交被拦且不发登录请求', async () => {
    const mock = stubLoginRoutes()
    await renderLogin()

    await fillCredentials(false)
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    expect(await screen.findByText('请完成人机验证')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/login')).toBe(0)
  })

  it('登录成功:载荷带 altcha payload,并按 redirect 参数回跳', async () => {
    const mock = stubLoginRoutes()
    await renderLogin({ redirect: '/supply' })
    await screen.findByText('人机验证')

    await fillCredentials(true)
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    await waitFor(() => expect(countMethodUrl(mock, 'POST', '/api/portal/auth/login')).toBe(1))
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/auth/login',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({
      loginName: 'portal-user',
      password: 'Secret#123',
      altcha: 'pow-payload-1',
    })
    expect(await screen.findByText('供需页探针')).toBeTruthy()
  })

  it('401:服务端文案就地呈现', async () => {
    stubLoginRoutes(() =>
      jsonResponse(401, { success: false, data: null, message: '登录名或密码不正确' }),
    )
    await renderLogin({ redirect: '/supply' })

    await fillCredentials(true)
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    expect(await screen.findByText('登录名或密码不正确')).toBeTruthy()
  })

  it('注册已提交的回执提示经 location.state 透出', async () => {
    stubLoginRoutes()
    await renderLogin({ state: { registered: true } })

    expect(await screen.findByText('注册已提交,等待管理员审核通过后即可登录')).toBeTruthy()
  })

  it('reason=expired 回跳:顶部出现"登录已过期"警示横幅', async () => {
    stubLoginRoutes()
    await renderLogin({ reason: 'expired' })

    expect(await screen.findByText('登录已过期,请重新登录')).toBeTruthy()
  })

  it('无 reason 时不出横幅', async () => {
    stubLoginRoutes()
    await renderLogin()

    await screen.findByText('人机验证')
    expect(screen.queryByText('登录已过期,请重新登录')).toBeNull()
  })
})
