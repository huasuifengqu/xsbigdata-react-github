import { PASSWORD_POLICY_HINT_FALLBACK } from '@shared/domain/passwordPolicy'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { PasswordPolicyHint } from './PasswordPolicyHint'

/**
 * 口令策略提示两态(密码方案批次 4 工作项 7):服务端文案拉取成功即覆盖显示;
 * 拉取失败静默落回退常量(与服务端 Describe 同文),提示不空窗。
 */

vi.mock('../api/auth', () => ({
  authApi: { passwordPolicy: vi.fn() },
}))

import { authApi } from '../api/auth'

function renderHint() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <PasswordPolicyHint />
    </QueryClientProvider>,
  )
}

describe('PasswordPolicyHint', () => {
  it('策略端点成功 → 显示服务端下发的文案', async () => {
    vi.mocked(authApi.passwordPolicy).mockResolvedValueOnce({ description: '服务端策略文案' })
    renderHint()
    expect(await screen.findByText('服务端策略文案')).toBeTruthy()
  })

  it('策略端点失败 → 落回退常量(与服务端 Describe 同文,提示不空窗)', async () => {
    vi.mocked(authApi.passwordPolicy).mockRejectedValueOnce(new Error('offline'))
    renderHint()
    await waitFor(() => expect(screen.getByText(PASSWORD_POLICY_HINT_FALLBACK)).toBeTruthy())
  })
})
