import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DeviceClassPage } from './index'

import { renderPage } from '../../../test/ui'

/**
 * 设备类别页(CrudListPage 之外的树形小表自管实现)冒烟:
 * 列表渲染、新增/编辑载荷(parentId 空串 → null)、删除确认、清单加载失败降级。
 */

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  edit: vi.fn(),
  remove: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/api/devices', () => ({
  devicesApi: {
    deviceClasses: {
      list: mocks.list,
      save: mocks.save,
      edit: mocks.edit,
      remove: mocks.remove,
    },
  },
}))

vi.mock('@/stores/toast', () => ({
  toast: { success: mocks.success, warning: mocks.warning, error: mocks.error },
}))

const ROWS = [
  {
    id: 1,
    name: '泵类',
    parentId: null,
    parentName: null,
    dataUnit: 'm³/h',
    sortOrder: 1,
    state: true,
    memo: '灌溉泵',
  },
  {
    id: 2,
    name: '深井泵',
    parentId: 1,
    parentName: '泵类',
    dataUnit: null,
    sortOrder: 2,
    state: false,
    memo: null,
  },
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue(ROWS)
  mocks.save.mockResolvedValue(null)
  mocks.edit.mockResolvedValue(null)
  mocks.remove.mockResolvedValue(null)
})

describe('设备类别页', () => {
  it('全量小表渲染:父类别、状态与数据单位列', async () => {
    renderPage(<DeviceClassPage />, {
      permissions: ['deviceClass:add', 'deviceClass:edit', 'deviceClass:delete'],
    })

    await waitFor(() => expect(screen.getByText('深井泵')).toBeTruthy())
    // "泵类"同时出现在行 1 的名称列与行 2 的父类别列
    expect(screen.getAllByText('泵类').length).toBe(2)
    expect(screen.getByText('m³/h')).toBeTruthy()
  })

  it('新增类别:parentId 空串折算为 null,载荷带名称与单位', async () => {
    renderPage(<DeviceClassPage />, {
      permissions: ['deviceClass:add', 'deviceClass:edit', 'deviceClass:delete'],
    })
    await waitFor(() => expect(screen.getAllByText('泵类').length).toBe(2))

    await userEvent.click(screen.getByRole('button', { name: /新增类别/ }))
    const dialog = await screen.findByRole('dialog')
    const nameInput = within(dialog).getAllByRole('textbox')[0]!
    await userEvent.type(nameInput, '阀门')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(mocks.save).toHaveBeenCalled())
    expect(mocks.save).toHaveBeenCalledWith({
      name: '阀门',
      parentId: null,
      dataUnit: '',
      sortOrder: 0,
      memo: '',
    })
    expect(mocks.success).toHaveBeenCalledWith('保存成功')
  })

  it('编辑类别:回填行值,保存按行 id 走 edit', async () => {
    renderPage(<DeviceClassPage />, {
      permissions: ['deviceClass:add', 'deviceClass:edit', 'deviceClass:delete'],
    })
    await waitFor(() => expect(screen.getByText('深井泵')).toBeTruthy())

    await userEvent.click(screen.getAllByRole('button', { name: /编\s*辑/ })[1]!)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByDisplayValue('深井泵')).toBeTruthy()
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(mocks.edit).toHaveBeenCalled())
    expect(mocks.edit).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ name: '深井泵', parentId: 1 }),
    )
  })

  it('删除需确认:确认文案带类别名,确认后按 id 提交', async () => {
    renderPage(<DeviceClassPage />, {
      permissions: ['deviceClass:add', 'deviceClass:edit', 'deviceClass:delete'],
    })
    await waitFor(() => expect(screen.getAllByText('泵类').length).toBe(2))

    await userEvent.click(screen.getAllByRole('button', { name: /删\s*除/ })[0]!)
    expect(await screen.findByText('确认删除类别「泵类」?')).toBeTruthy()

    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /删\s*除/ }))
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith(1))
    expect(mocks.success).toHaveBeenCalledWith('删除成功')
  })

  it('类别清单加载失败:整卡降级为错误提示', async () => {
    mocks.list.mockRejectedValueOnce(new Error('boom'))
    renderPage(<DeviceClassPage />, {
      permissions: ['deviceClass:add', 'deviceClass:edit', 'deviceClass:delete'],
    })
    expect(await screen.findByText('类别清单加载失败')).toBeTruthy()
    expect(screen.queryByText('泵类')).toBeNull()
  })
})
