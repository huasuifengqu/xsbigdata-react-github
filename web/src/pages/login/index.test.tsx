import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LoginPage } from './index'

/**
 * 登录页渐进验证码(批次 B5 前端配套):登录失败后验证码块出现,再次提交携带
 * captchaId/captchaCode。authApi 与 useAuthActions 模块级 mock,表单校验走页面真实现。
 */

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  captcha: vi.fn(),
}))

vi.mock('../../api/auth', () => ({
  authApi: {
    setupState: vi.fn().mockResolvedValue({ required: false }),
    captcha: mocks.captcha,
    me: vi.fn(),
  },
}))

vi.mock('../../hooks/useAuthActions', () => ({
  useAuthActions: () => ({
    probe: vi.fn(),
    login: mocks.login,
    logout: vi.fn(),
    setup: vi.fn(),
    switchBase: vi.fn(),
  }),
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <LoginPage />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

async function submitForm() {
  const inputs = document.querySelectorAll('form input')
  await userEvent.type(inputs[0] as HTMLElement, 'admin')
  await userEvent.type(inputs[1] as HTMLElement, 'WrongPass123')
  await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }))
}

beforeEach(() => {
  mocks.login.mockReset()
  mocks.captcha.mockReset()
  mocks.captcha.mockResolvedValue({ captchaId: 'cap-1', image: 'data:image/png;base64,AAA' })
})

describe('LoginPage 渐进验证码', () => {
  it('登录失败后验证码块出现并换新题', async () => {
    mocks.login.mockRejectedValueOnce(new Error('用户名或密码错误'))
    renderPage()
    await submitForm()

    await waitFor(() => expect(screen.getByText('验证码')).toBeTruthy())
    expect(screen.getByRole('img', { name: '验证码' })).toBeTruthy()
  })

  it('再次提交携带 captchaId 与输入的验证码', async () => {
    mocks.login
      .mockRejectedValueOnce(new Error('用户名或密码错误'))
      .mockResolvedValueOnce(undefined)
    renderPage()
    await submitForm()
    await waitFor(() => expect(screen.getByText('验证码')).toBeTruthy())

    const captchaInput = document.querySelectorAll('form input')[2] as HTMLInputElement
    await userEvent.type(captchaInput, 'ab3d')
    await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    await waitFor(() =>
      expect(mocks.login).toHaveBeenLastCalledWith(
        'admin',
        'WrongPass123',
        { captchaId: 'cap-1', captchaCode: 'ab3d' },
      ),
    )
  })
})
