import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CHALLENGE } from '../../test/payloads'
import {
  clearXsrfCookie,
  envelopeOk,
  jsonResponse,
  stubFetch,
  type FetchMock,
} from '../../test/http-stub'
import { renderPage } from '../../test/ui'
import { RegisterPage } from './Register'

/**
 * 门户注册页判据:
 * - 身份档位只有个人/企业(专家经管理端审核授予,前端不提供选项);
 * - 验证码必填、密码一致性、企业要件(公司名称/税号)前置拦截——校验不过不发请求;
 * - 合法提交载荷(选填空串折叠、验证码挑战 id 一并携带),成功携回执跳登录页;
 * - 服务端拒绝:文案就地呈现并刷新验证码。
 * fetch 全程桩替,零真实网络。
 */

/** 统计「方法 + 精确 URL」的调用次数。 */
function countMethodUrl(mock: FetchMock, method: string, url: string): number {
  return mock.mock.calls.filter(
    (c) => String(c[0] ?? '') === url && String(c[1]?.method ?? 'GET').toUpperCase() === method,
  ).length
}

function stubRegisterRoutes(registerRespond?: () => Response) {
  return stubFetch([
    { method: 'GET', url: '/api/portal/auth/captcha', respond: () => envelopeOk(CHALLENGE) },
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

function renderRegister() {
  return renderPage(
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/login" element={<LoginProbe />} />
    </Routes>,
    { entries: ['/register'] },
  )
}

/** 文本框序(文档序):登录名/手机号/姓名/邮箱/公司名称/公司税号/验证码。 */
async function textboxes(): Promise<HTMLInputElement[]> {
  const boxes = await screen.findAllByRole('textbox')
  return boxes as HTMLInputElement[]
}

/** 填个人档必填项(登录名/手机号/密码对)。 */
async function fillRequired(boxes: HTMLInputElement[]) {
  await userEvent.type(boxes[0] as HTMLInputElement, 'portal-new')
  await userEvent.type(boxes[1] as HTMLInputElement, '13800001234')
  const pwds = document.querySelectorAll('input[type="password"]')
  await userEvent.type(pwds[0] as HTMLElement, 'Abcdef12')
  await userEvent.type(pwds[1] as HTMLElement, 'Abcdef12')
}

beforeEach(() => {
  clearXsrfCookie()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('注册页(RegisterPage)', () => {
  it('身份档位只有个人/企业,专家不给选项', async () => {
    stubRegisterRoutes()
    renderRegister()

    await screen.findByRole('button', { name: /个\s*人/ })
    expect(screen.getByRole('button', { name: /企\s*业/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /专\s*家/ })).toBeNull()
  })

  it('验证码必填:缺验证码就地报错且不发请求', async () => {
    const mock = stubRegisterRoutes()
    renderRegister()
    await fillRequired(await textboxes())

    fireEvent.click(screen.getByRole('button', { name: /注\s*册/ }))
    expect(await screen.findByText('请输入验证码')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/register')).toBe(0)
  })

  it('密码不一致:确认密码字段就地报错且不发请求', async () => {
    const mock = stubRegisterRoutes()
    renderRegister()
    await fillRequired(await textboxes())
    const pwds = document.querySelectorAll('input[type="password"]')
    await userEvent.type(pwds[1] as HTMLElement, '9')
    const boxes = await screen.findAllByRole('textbox')
    await userEvent.type(boxes[boxes.length - 1] as HTMLInputElement, 'ab12')

    fireEvent.click(screen.getByRole('button', { name: /注\s*册/ }))
    expect(await screen.findByText('两次输入的密码不一致')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/register')).toBe(0)
  })

  it('企业档缺公司名称/税号被拦截,不发请求', async () => {
    const mock = stubRegisterRoutes()
    renderRegister()
    fireEvent.click(await screen.findByRole('button', { name: /企\s*业/ }))
    await fillRequired(await textboxes())
    const boxes = await screen.findAllByRole('textbox')
    await userEvent.type(boxes[boxes.length - 1] as HTMLInputElement, 'ab12')

    fireEvent.click(screen.getByRole('button', { name: /注\s*册/ }))
    expect(await screen.findByText('企业用户必须填写公司名称')).toBeTruthy()
    expect(screen.getByText('企业用户必须填写公司税号')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/register')).toBe(0)
  })

  it('个人档合法提交:载荷折叠选填空串并携验证码挑战 id,成功携回执跳登录页', async () => {
    const mock = stubRegisterRoutes()
    renderRegister()
    const boxes = await textboxes()
    await fillRequired(boxes)
    await userEvent.type(boxes[2] as HTMLInputElement, '张新')
    await userEvent.type(boxes[boxes.length - 1] as HTMLInputElement, 'ab12')

    fireEvent.click(screen.getByRole('button', { name: /注\s*册/ }))

    await waitFor(() => expect(countMethodUrl(mock, 'POST', '/api/portal/auth/register')).toBe(1))
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/auth/register',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({
      level: 'Personal',
      loginName: 'portal-new',
      password: 'Abcdef12',
      captchaId: 'cap-1',
      captchaCode: 'ab12',
      mobilePhone: '13800001234',
      customerName: '张新',
    })
    expect(await screen.findByText('登录页探针(带注册回执)')).toBeTruthy()
  })

  it('服务端拒绝:文案就地呈现并自动刷新验证码', async () => {
    const mock = stubRegisterRoutes(() =>
      jsonResponse(200, { success: false, data: null, message: '登录名已存在' }),
    )
    renderRegister()
    const boxes = await textboxes()
    await fillRequired(boxes)
    await userEvent.type(boxes[boxes.length - 1] as HTMLInputElement, 'ab12')

    fireEvent.click(screen.getByRole('button', { name: /注\s*册/ }))
    expect(await screen.findByText('登录名已存在')).toBeTruthy()
    await waitFor(() => expect(countMethodUrl(mock, 'GET', '/api/portal/auth/captcha')).toBe(2))
  })
})
