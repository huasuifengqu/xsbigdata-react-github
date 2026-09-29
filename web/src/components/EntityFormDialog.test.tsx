import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { EntityFormDialog, type FormField } from './EntityFormDialog'

/**
 * EntityFormDialog(antd×rhf Controller 接线)组件测试(F 批):
 * 提交载荷形状、必填校验、create/edit 模式对 addOnly 字段的差异。
 */

const FIELDS: FormField[] = [
  { name: 'name', label: '名称', control: 'text', required: true },
  { name: 'initialPassword', label: '初始密码', control: 'password', addOnly: true },
]

describe('EntityFormDialog', () => {
  it('create 模式:addOnly 字段渲染,提交载荷含全部字段', async () => {
    const onSave = vi.fn()
    render(
      <EntityFormDialog
        title="新增"
        mode="create"
        fields={FIELDS}
        values={{}}
        onSave={onSave}
        onClose={() => {}}
      />,
    )

    expect(screen.getByText('初始密码')).toBeTruthy()
    const boxes = screen.getAllByRole('textbox')
    // 字段顺序即渲染顺序:name(textbox)在前;密码框 type=password 不在 textbox role 内
    await userEvent.type(boxes[0]!, '传感器A')
    const pwd = document.querySelector('input[type="password"]') as HTMLInputElement
    await userEvent.type(pwd, 'Init#123')
    await userEvent.click(screen.getByRole('button', { name: '保 存' }))

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ name: '传感器A', initialPassword: 'Init#123' }),
      ),
    )
  })

  it('edit 模式:addOnly 字段隐藏且不参与提交', async () => {
    const onSave = vi.fn()
    render(
      <EntityFormDialog
        title="编辑"
        mode="edit"
        fields={FIELDS}
        values={{ name: '旧名', initialPassword: '旧密码' }}
        onSave={onSave}
        onClose={() => {}}
      />,
    )

    expect(screen.queryByText('初始密码')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: '保 存' }))
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: '旧名' })),
    )
  })

  it('required 字段留空提交:就地报错且不回调', async () => {
    const onSave = vi.fn()
    render(
      <EntityFormDialog
        title="新增"
        mode="create"
        fields={[{ name: 'name', label: '名称', control: 'text', required: true }]}
        values={{}}
        onSave={onSave}
        onClose={() => {}}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: '保 存' }))
    expect((await screen.findAllByText('名称不能为空')).length).toBeGreaterThan(0)
    expect(onSave).not.toHaveBeenCalled()
  })
})
