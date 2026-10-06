import { useLocation } from '@tanstack/react-router'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  clearXsrfCookie,
  envelopeOk,
  jsonResponse,
  stubFetch,
  type FetchMock,
} from '../../test/http-stub'
import { renderWithRouter } from '../../test/renderWithRouter'
import { RegisterPage } from './Register'

/**
 * 门户注册页判据(2026-10-04 起 ALTCHA 人机验证,强制):
 * - 身份档位只有个人/企业(专家经管理端审核授予,前端不提供选项);
 * - 密码一致性、企业要件(公司名称/税号)前置拦截;验证未完成提交被拦——校验不过不发请求;
 * - 合法提交载荷(选填空串折叠、altcha payload 一并携带),成功携回执跳登录页;
 * - 服务端拒绝:文案就地呈现。
 * fetch 全程桩替,零真实网络(挑战由 widget 直连,不在 http 桩面内;
 * AltchaField 以受控 stub 替代,理由同 Login.test)。
 */

vi.mock('@shared/components/AltchaField', () => ({
  // 受控 stub:点击即视为 PoW 解出,onPayload 上抛 payload
  AltchaField: ({ onPayload }: { onPayload: (payload: string | null) => void }) => (
    <button type="button" onClick={() => onPayload('pow-payload-1')}>
      模拟验证完成
    </button>
  ),
}))

/** 统计「方法 + 精确 URL」的调用次数。 */
function countMethodUrl(mock: FetchMock, method: string, url: string): number {
  return mock.mock.calls.filter(
    (c) => String(c[0] ?? '') === url && String(c[1]?.method ?? 'GET').toUpperCase() === method,
  ).length
}

function stubRegisterRoutes(registerRespond?: () => Response) {
  return stubFetch([
    {
      // 口令策略提示(密码方案批次 5):注册页挂载即查,桩替服务端文案
      method: 'GET',
      url: '/api/portal/auth/password-policy',
      respond: () => envelopeOk({ description: '服务端口令策略文案' }),
    },
    {
      method: 'POST',
      url: '/api/portal/auth/register',
      respond: registerRespond ?? (() => envelopeOk(null)),
    },
  ])
}

/** 登录页探针:透出 location.state 的注册回执。 */
function LoginProbe() {
  const location = useLocation()
  const registered = (location.state as { registered?: boolean } | null)?.registered === true
  return <div>登录页探针({registered ? '带注册回执' : '无回执'})</div>
}

/** 注册页路由壳(renderWithRouter 即席树):/login 探针承接注册成功跳转落点。 */
function renderRegister() {
  return renderWithRouter(<RegisterPage />, {
    path: '/register',
    extra: [{ path: '/login', element: <LoginProbe /> }],
  })
}

/** 文本框序(文档序):登录名/手机号/姓名/邮箱/公司名称/公司税号。 */
async function textboxes(): Promise<HTMLInputElement[]> {
  const boxes = await screen.findAllByRole('textbox')
  return boxes as HTMLInputElement[]
}

/** 填个人档必填项(登录名/手机号/密码对)并(可选)完成人机验证。 */
async function fillRequired(boxes: HTMLInputElement[], completeAltcha: boolean) {
  await userEvent.type(boxes[0] as HTMLInputElement, 'portal-new')
  await userEvent.type(boxes[1] as HTMLInputElement, '13800001234')
  const pwds = document.querySelectorAll('input[type="password"]')
  await userEvent.type(pwds[0] as HTMLElement, 'Abcdef12')
  await userEvent.type(pwds[1] as HTMLElement, 'Abcdef12')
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

describe('注册页(RegisterPage)', () => {
  it('密码字段下方挂口令策略提示,服务端下发文案覆盖显示', async () => {
    stubRegisterRoutes()
    await renderRegister()

    expect(await screen.findByText('服务端口令策略文案')).toBeTruthy()
  })

  it('身份档位只有个人/企业,专家不给选项', async () => {
    stubRegisterRoutes()
    await renderRegister()

    await screen.findByRole('button', { name: /个\s*人/ })
    expect(screen.getByRole('button', { name: /企\s*业/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /专\s*家/ })).toBeNull()
  })

  it('验证未完成:就地报错且不发请求', async () => {
    const mock = stubRegisterRoutes()
    await renderRegister()
    await fillRequired(await textboxes(), false)

    fireEvent.click(screen.getByRole('button', { name: /注\s*册/ }))
    expect(await screen.findByText('请完成人机验证')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/register')).toBe(0)
  })

  it('密码不一致:确认密码字段就地报错且不发请求', async () => {
    const mock = stubRegisterRoutes()
    await renderRegister()
    await fillRequired(await textboxes(), false)
    const pwds = document.querySelectorAll('input[type="password"]')
    await userEvent.type(pwds[1] as HTMLElement, '9')

    fireEvent.click(screen.getByRole('button', { name: /注\s*册/ }))
    expect(await screen.findByText('两次输入的密码不一致')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/register')).toBe(0)
  })

  it('企业档缺公司名称/税号被拦截,不发请求', async () => {
    const mock = stubRegisterRoutes()
    await renderRegister()
    fireEvent.click(await screen.findByRole('button', { name: /企\s*业/ }))
    await fillRequired(await textboxes(), true)

    fireEvent.click(screen.getByRole('button', { name: /注\s*册/ }))
    expect(await screen.findByText('企业用户必须填写公司名称')).toBeTruthy()
    expect(screen.getByText('企业用户必须填写公司税号')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/register')).toBe(0)
  })

  it('个人档合法提交:载荷折叠选填空串并携 altcha payload,成功携回执跳登录页', async () => {
    const mock = stubRegisterRoutes()
    await renderRegister()
    const boxes = await textboxes()
    await fillRequired(boxes, true)
    await userEvent.type(boxes[2] as HTMLInputElement, '张新')

    fireEvent.click(screen.getByRole('button', { name: /注\s*册/ }))

    await waitFor(() => expect(countMethodUrl(mock, 'POST', '/api/portal/auth/register')).toBe(1))
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/auth/register',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({
      level: 'Personal',
      loginName: 'portal-new',
      password: 'Abcdef12',
      altcha: 'pow-payload-1',
      mobilePhone: '13800001234',
      customerName: '张新',
    })
    expect(await screen.findByText('登录页探针(带注册回执)')).toBeTruthy()
  })

  it('服务端拒绝:文案就地呈现', async () => {
    stubRegisterRoutes(() =>
      jsonResponse(200, { success: false, data: null, message: '登录名已存在' }),
    )
    await renderRegister()
    await fillRequired(await textboxes(), true)

    fireEvent.click(screen.getByRole('button', { name: /注\s*册/ }))
    expect(await screen.findByText('登录名已存在')).toBeTruthy()
  })
})
