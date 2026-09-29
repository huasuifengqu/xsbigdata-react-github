import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { MenuCheckTree } from './MenuCheckTree'
import type { MenuCheckNode } from '../lib/menuTree'

/**
 * 菜单勾选树组件测试(F 批):受控集合的子树级联勾/取消与半选回显。
 * 自管勾选语义(antd Tree checkedKeys 级联无法表达"目录 id + 子节点部分勾选")是契约,钉死。
 * 勾选位 = 每行的 Checkbox;行名点击同样触发勾选(Typography.Text onClick)。
 */

const TREE: MenuCheckNode[] = [
  {
    id: 1,
    label: '系统管理',
    children: [
      { id: 11, label: '用户管理', children: [] },
      { id: 12, label: '角色管理', children: [] },
    ],
  },
  { id: 2, label: '工作台', children: [] },
]

const checkboxes = () => screen.getAllByRole('checkbox')

describe('MenuCheckTree', () => {
  it('勾选目录:整棵子树 id 进入受控集合', async () => {
    const onChange = vi.fn()
    render(<MenuCheckTree nodes={TREE} value={new Set()} onChange={onChange} />)

    // 第一个 checkbox 是"系统管理"(深度 0 第一行)
    await userEvent.click(checkboxes()[0]!)
    expect(onChange).toHaveBeenCalledTimes(1)
    const next = onChange.mock.calls[0]![0] as Set<number>
    expect([...next].sort()).toEqual([1, 11, 12])
  })

  it('已勾目录再点:整棵子树从集合移除', async () => {
    const onChange = vi.fn()
    render(<MenuCheckTree nodes={TREE} value={new Set([1, 11, 12])} onChange={onChange} />)

    await userEvent.click(checkboxes()[0]!)
    const next = onChange.mock.calls[0]![0] as Set<number>
    expect([...next]).toEqual([])
  })

  it('部分子节点勾选:父节点呈半选(indeterminate)', () => {
    render(<MenuCheckTree nodes={TREE} value={new Set([11])} onChange={vi.fn()} />)
    const boxes = checkboxes()
    const sysBox = boxes[0]! as HTMLInputElement
    const userBox = boxes[1]! as HTMLInputElement
    const roleBox = boxes[2]! as HTMLInputElement
    expect(userBox.checked).toBe(true)
    expect(roleBox.checked).toBe(false)
    expect(sysBox.checked).toBe(false)
    expect(sysBox).toHaveProperty('indeterminate', true)
  })

  it('叶子勾选只影响自身,不级联兄弟', async () => {
    const onChange = vi.fn()
    render(<MenuCheckTree nodes={TREE} value={new Set([11])} onChange={onChange} />)
    await userEvent.click(checkboxes()[2]!) // 角色管理
    const next = onChange.mock.calls[0]![0] as Set<number>
    expect([...next].sort()).toEqual([11, 12])
  })
})
