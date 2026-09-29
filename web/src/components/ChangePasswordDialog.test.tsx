import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '@shared/api/http'
import { describe, expect, it, vi } from 'vitest'

import { ChangePasswordDialog } from './ChangePasswordDialog'

/**
 * 自助改密弹窗(批次 B7 前端配套):三字段校验、服务端文案回显、成功 toast + 关闭。
 * authApi 与 toast 模块级 mock,rhf+valibot 校验走真实现。
 */

vi.mock('../api/auth', () => ({
  authApi: { changePassword: vi.fn() },
}))

vi.mock('../stores/toast', () => ({
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}))

import { authApi } from '../api/auth'
import { toast } from '../stores/toast'

function open() {
  render(<ChangePasswordDialog open onClose={() => {}} />)
}

const fill = async (label: RegExp, value: string) => {
  // antd Input.Password 渲染 type=password 的 input,label 文案在其上方段落里,按 DOM 顺序取
  const boxes = screen.getAllByPlaceholderText
  void boxes
  const inputs = document.querySelectorAll('input[type="password"]')
  const index = label.source.includes('原') ? 0 : label.source.includes('确认') ? 2 : 1
  await userEvent.type(inputs[index] as HTMLElement, value)
}

describe('ChangePasswordDialog', () => {
  it('三字段合法提交 → changePassword 调用 + 成功 toast', async () => {
    vi.mocked(authApi.changePassword).mockResolvedValueOnce(null)
    open()

    await fill(/原密码/, 'OldPass123')
    await fill(/新密码/, 'BrandNew#456')
    await fill(/确认新密码/, 'BrandNew#456')
    await userEvent.click(screen.getByRole('button', { name: '确 定' }))

    await waitFor(() =>
      expect(authApi.changePassword).toHaveBeenCalledWith('OldPass123', 'BrandNew#456'),
    )
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
  })

  it('两次新密码不一致 → 就地报错且不提交', async () => {
    open()
    await fill(/原密码/, 'OldPass123')
    await fill(/新密码/, 'BrandNew#456')
    await fill(/确认新密码/, 'BrandNew#457')
    await userEvent.click(screen.getByRole('button', { name: '确 定' }))

    await waitFor(() =>
      expect(screen.getAllByText('两次输入的密码不一致').length).toBeGreaterThan(0),
    )
    expect(authApi.changePassword).not.toHaveBeenCalled()
  })

  it('新密码强度不足 → 强度文案', async () => {
    open()
    await fill(/原密码/, 'OldPass123')
    await fill(/新密码/, 'short1a')
    await userEvent.click(screen.getByRole('button', { name: '确 定' }))

    await waitFor(() =>
      expect(screen.getAllByText(/密码至少 10 位/).length).toBeGreaterThan(0),
    )
    expect(authApi.changePassword).not.toHaveBeenCalled()
  })

  it('服务端拒绝(原密码不正确)→ 错误 Alert 回显', async () => {
    vi.mocked(authApi.changePassword).mockRejectedValueOnce(new ApiError(400, '原密码不正确'))
    open()
    await fill(/原密码/, 'WrongOld123')
    await fill(/新密码/, 'BrandNew#456')
    await fill(/确认新密码/, 'BrandNew#456')
    await userEvent.click(screen.getByRole('button', { name: '确 定' }))

    await waitFor(() => expect(screen.getByText('原密码不正确')).toBeTruthy())
  })
})
