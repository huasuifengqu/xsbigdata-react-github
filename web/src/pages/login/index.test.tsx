import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LoginPage } from './index'

/**
 * 登录页渐进人机验证(2026-10-04 起为 ALTCHA PoW,B5 语义保留):登录失败后验证块出现,
 * 验证完成后再次提交携带 altcha payload。authApi 与 useAuthActions 模块级 mock,
 * 表单校验走页面真实现;AltchaField 以受控 stub 替代(真实 web component 依赖
 * crypto.subtle 的 secure context,jsdom 不可用)。
 */

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
}))

vi.mock('@shared/components/AltchaField', () => ({
  // 受控 stub:点击即视为 PoW 解出,onPayload 上抛 payload(与真实 widget 的
  // statechange→verified 语义对齐)
  AltchaField: ({ onPayload }: { onPayload: (payload: string | null) => void }) => (
    <button type="button" onClick={() => onPayload('pow-payload-1')}>
      模拟验证完成
    </button>
  ),
}))

vi.mock('../../api/auth', () => ({
  authApi: {
    setupState: vi.fn().mockResolvedValue({ required: false }),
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
})

describe('LoginPage 渐进人机验证', () => {
  it('登录失败后人机验证块出现', async () => {
    mocks.login.mockRejectedValueOnce(new Error('用户名或密码错误'))
    renderPage()
    await submitForm()

    await waitFor(() => expect(screen.getByText('人机验证')).toBeTruthy())
    expect(screen.getByRole('button', { name: '模拟验证完成' })).toBeTruthy()
  })

  it('验证完成后再次提交携带 altcha payload', async () => {
    mocks.login
      .mockRejectedValueOnce(new Error('用户名或密码错误'))
      .mockResolvedValueOnce(undefined)
    renderPage()
    await submitForm()
    await waitFor(() => expect(screen.getByText('人机验证')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: '模拟验证完成' }))
    await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    await waitFor(() =>
      expect(mocks.login).toHaveBeenLastCalledWith('admin', 'WrongPass123', 'pow-payload-1'),
    )
  })

  it('验证未完成时再次提交被前端拦下,不发请求', async () => {
    mocks.login.mockRejectedValueOnce(new Error('用户名或密码错误'))
    renderPage()
    await submitForm()
    await waitFor(() => expect(screen.getByText('人机验证')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    // 首次失败那一次之外不再发新请求,且就地给出同款文案
    expect(mocks.login).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByText('请完成人机验证后再登录')).toBeTruthy())
  })
})
