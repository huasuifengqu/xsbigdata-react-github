import { toast } from '@/stores/toast'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { muteUnhandledRejection } from '../../../test/processGuard'
import { renderPage } from '../../../test/ui'

import { QuarantinePage } from './index'

// 认领失败臂会触发页面 `void mutateAsync()` 的逃逸 rejection(见 processGuard 说明)
muteUnhandledRejection()

/**
 * 隔离数据页直测:勾选行与"按当前筛选"两种批量处置范围、忽略备注必填、
 * 重放确认、状态筛选即选即查、汇总标签与空态、失败 toast。
 */

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  summary: vi.fn(),
  claim: vi.fn(),
  ignore: vi.fn(),
  replay: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/api/etl', () => ({
  etlApi: {
    quarantine: {
      list: mocks.list,
      summary: mocks.summary,
      claim: mocks.claim,
      ignore: mocks.ignore,
      replay: mocks.replay,
    },
  },
}))

vi.mock('@/stores/toast', () => ({
  toast: { success: mocks.success, warning: mocks.warning, error: mocks.error },
}))

function qRow(overrides: Record<string, unknown>) {
  return {
    legacyTable: 't_sensor_value',
    legacyId: 5,
    deviceCode: 'dev-01',
    reason: 'bad-value',
    reportTime: '2026-09-30T08:00:00',
    reportValue: '9999',
    status: 'pending',
    claimedBy: null,
    handleNote: null,
    batchAt: '2026-09-30T09:00:00',
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({
    items: [qRow({}), qRow({ legacyId: 6, deviceCode: 'dev-02', reason: 'unmapped-device' })],
    total: 2,
  })
  mocks.summary.mockResolvedValue([{ reason: 'bad-value', status: 'pending', count: 3 }])
})

describe('隔离数据页:列表与汇总', () => {
  it('行渲染原因/状态标签与来源键,汇总区呈现计数标签', async () => {
    renderPage(<QuarantinePage />, { permissions: ['quarantine:handle'] })

    await waitFor(() => expect(screen.getByText('dev-01')).toBeTruthy())
    expect(screen.getByText('坏值')).toBeTruthy()
    expect(screen.getByText('未映射设备')).toBeTruthy()
    expect(screen.getAllByText('待处置').length).toBe(2)
    expect(screen.getByText('坏值·待处置: 3')).toBeTruthy()
  })

  it('汇总为空:呈现暂无隔离数据', async () => {
    mocks.summary.mockResolvedValue([])
    renderPage(<QuarantinePage />, { permissions: ['quarantine:handle'] })

    expect(await screen.findByText('暂无隔离数据')).toBeTruthy()
  })

  it('状态筛选即选即查', async () => {
    const { fireEvent } = await import('@testing-library/react')
    renderPage(<QuarantinePage />, { permissions: ['quarantine:handle'] })
    await waitFor(() => expect(screen.getByText('dev-01')).toBeTruthy())

    fireEvent.mouseDown(screen.getAllByRole('combobox')[1]!)
    await userEvent.click(await screen.findByTitle('已认领'))

    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'claimed' }),
        expect.anything(),
      ),
    )
  })
})

describe('隔离数据页:批量处置范围', () => {
  it('无勾选:认领按当前筛选批量处置(空筛选即缺省载荷)', async () => {
    mocks.claim.mockResolvedValue(null)
    renderPage(<QuarantinePage />, { permissions: ['quarantine:handle'] })
    await waitFor(() => expect(screen.getByText('dev-01')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /认\s*领/ }))
    await waitFor(() =>
      expect(mocks.claim).toHaveBeenCalledWith({
        reason: undefined,
        status: undefined,
        from: undefined,
        to: undefined,
      }),
    )
    expect(mocks.success).toHaveBeenCalledWith('认领完成')
  })

  it('勾选行后:处置只作用于勾选行(ids 载荷)', async () => {
    mocks.claim.mockResolvedValue(null)
    renderPage(<QuarantinePage />, { permissions: ['quarantine:handle'] })
    await waitFor(() => expect(screen.getByText('dev-01')).toBeTruthy())

    const boxes = screen.getAllByRole('checkbox')
    // 第一个是表头全选,其后为数据行
    await userEvent.click(boxes[1]!)
    expect(await screen.findByText(/已勾选 1 行/)).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: /认\s*领/ }))
    await waitFor(() =>
      expect(mocks.claim).toHaveBeenCalledWith({
        ids: [{ legacyTable: 't_sensor_value', legacyId: 5 }],
      }),
    )
  })
})

describe('隔离数据页:忽略与重放', () => {
  it('忽略:备注留空被拦截,填写后随处置范围一并提交', async () => {
    mocks.ignore.mockResolvedValue(null)
    renderPage(<QuarantinePage />, { permissions: ['quarantine:handle'] })
    await waitFor(() => expect(screen.getByText('dev-01')).toBeTruthy())

    const boxes = screen.getAllByRole('checkbox')
    await userEvent.click(boxes[1]!)

    await userEvent.click(screen.getByRole('button', { name: /忽\s*略/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*认\s*忽\s*略/ }))

    // 原生约束校验接管:输入框声明 required+pattern,浏览器拦截空值提交并聚焦,
    // 手写 toast 分支已删(2026-10-13 WebAPI 审查 §2.3),ignore 不应被调用
    const noteInput = within(dialog).getByRole('textbox')
    expect(noteInput.hasAttribute('required')).toBe(true)
    expect(noteInput.getAttribute('pattern')).toBe('\\S.*')
    expect(mocks.warning).not.toHaveBeenCalled()
    expect(mocks.ignore).not.toHaveBeenCalled()

    await userEvent.type(within(dialog).getByRole('textbox'), '传感器已拆除')
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*认\s*忽\s*略/ }))
    await waitFor(() =>
      expect(mocks.ignore).toHaveBeenCalledWith({
        ids: [{ legacyTable: 't_sensor_value', legacyId: 5 }],
        note: '传感器已拆除',
      }),
    )
    expect(mocks.success).toHaveBeenCalledWith('忽略完成')
  })

  it('重放:确认文案说明合并语义,确认后提交且成功清窗', async () => {
    mocks.replay.mockResolvedValue(null)
    renderPage(<QuarantinePage />, { permissions: ['quarantine:handle'] })
    await waitFor(() => expect(screen.getByText('dev-01')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /重\s*放/ }))
    expect(await screen.findByText(/合并进传感器读数表/)).toBeTruthy()

    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /继\s*续\s*重\s*放/ }))
    await waitFor(() => expect(mocks.replay).toHaveBeenCalled())
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('重放完成'))
  })

  it('认领失败:toast 呈现后端错误', async () => {
    mocks.claim.mockRejectedValueOnce(new Error('boom'))
    renderPage(<QuarantinePage />, { permissions: ['quarantine:handle'] })
    await waitFor(() => expect(screen.getByText('dev-01')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /认\s*领/ }))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
  })
})
