import { toast } from '@/stores/toast'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { muteUnhandledRejection } from '../../../test/processGuard'
import { renderPage } from '../../../test/ui'

import { AlertEventPage } from './index'

// 评估失败臂会触发页面 `void mutateAsync()` 的逃逸 rejection(见 processGuard 说明)
muteUnhandledRejection()

/**
 * 告警记录页直测:未读行标记已读状态机、全部已读/手动评估确认与载荷、
 * SignalR 推送按当前筛选命中的防抖重拉(网络面判定)、权限显隐与错误 toast。
 */

type PushEvent = { event: { baseId: number; occurredAt: string; targetType: string } }

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  evaluate: vi.fn(),
  startAlertHub: vi.fn(),
  pushHandler: null as
    | ((payload: { event: { baseId: number; occurredAt: string; targetType: string } }) => void)
    | null,
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/api/devices', () => ({
  devicesApi: {
    alerts: {
      list: mocks.list,
      markRead: mocks.markRead,
      markAllRead: mocks.markAllRead,
      evaluate: mocks.evaluate,
    },
  },
}))

vi.mock('@/api/signalr', () => ({
  startAlertHub: mocks.startAlertHub,
  // 捕获推送订阅回调:用例直接注入推送事件驱动重拉判定
  onAlertPush: vi.fn((handler: (payload: PushEvent) => void) => {
    mocks.pushHandler = handler
    return () => {
      mocks.pushHandler = null
    }
  }),
}))

vi.mock('@/stores/toast', () => ({
  toast: { success: mocks.success, warning: mocks.warning, error: mocks.error },
}))

function aRow(overrides: Record<string, unknown>) {
  return {
    id: 31,
    isRead: false,
    readAt: null,
    occurredAt: '2026-09-30 08:00:00',
    targetType: 'Sensor',
    targetName: '水温计-01',
    alertType: 'OverUpper',
    value: 35,
    threshold: 30,
    content: '超上限通知',
    notifyState: 'Sent',
    notifiedAt: '2026-09-30 08:01:00',
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.pushHandler = null
  mocks.list.mockResolvedValue({
    items: [
      aRow({}),
      aRow({
        id: 32,
        targetName: '闸泵-02',
        isRead: true,
        readAt: '2026-09-30 09:00:00',
        alertType: 'Offline',
        value: null,
        threshold: null,
        notifyState: 'Pending',
      }),
    ],
    total: 2,
  })
  mocks.markRead.mockResolvedValue(null)
  mocks.markAllRead.mockResolvedValue(3)
  mocks.evaluate.mockResolvedValue(2)
  mocks.startAlertHub.mockResolvedValue(undefined)
})

describe('告警记录页:列表与标记已读', () => {
  it('未读行出现标记已读入口且已读行没有;告警类型与阈值列按文案呈现', async () => {
    renderPage(<AlertEventPage />, { permissions: ['alertEvent:evaluate'] })

    await waitFor(() => expect(screen.getByText('水温计-01')).toBeTruthy())
    expect(screen.getByText('超上限')).toBeTruthy()
    expect(screen.getByText('35 (阈值 30)')).toBeTruthy()
    expect(screen.getByRole('button', { name: /标\s*记\s*已\s*读/ })).toBeTruthy()
    const readRow = screen.getByText('水温计-01').closest('tr')!.parentElement!
    expect(within(readRow).getAllByRole('button', { name: /标\s*记\s*已\s*读/ }).length).toBe(1)
  })

  it('标记已读:按行 id 提交并提示已读', async () => {
    renderPage(<AlertEventPage />, { permissions: ['alertEvent:evaluate'] })
    await waitFor(() => expect(screen.getByText('水温计-01')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /标\s*记\s*已\s*读/ }))
    await waitFor(() => expect(mocks.markRead).toHaveBeenCalledWith([31]))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('已读'))
  })

  it('标记已读失败:错误 toast 提示(不裸抛 Error.message)', async () => {
    mocks.markRead.mockRejectedValueOnce(new Error('boom'))
    renderPage(<AlertEventPage />, { permissions: ['alertEvent:evaluate'] })
    await waitFor(() => expect(screen.getByText('水温计-01')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /标\s*记\s*已\s*读/ }))
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('操作失败,请重试'))
  })
})

describe('告警记录页:全部已读与手动评估', () => {
  it('全部已读:确认后提交,成功文案携带影响条数', async () => {
    renderPage(<AlertEventPage />, { permissions: ['alertEvent:evaluate'] })
    await waitFor(() => expect(screen.getByText('水温计-01')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /全\s*部\s*已\s*读/ }))
    expect(await screen.findByText('将当前全部未读告警标记为已读?')).toBeTruthy()
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /确\s*定/ }),
    )
    await waitFor(() => expect(mocks.markAllRead).toHaveBeenCalled())
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('已读 3 条'))
  })

  it('手动评估:确认后提交,成功文案携带新增条数', async () => {
    renderPage(<AlertEventPage />, { permissions: ['alertEvent:evaluate'] })
    await waitFor(() => expect(screen.getByText('水温计-01')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /手\s*动\s*评\s*估/ }))
    expect(await screen.findByText('立即执行一轮阈值告警评估?')).toBeTruthy()
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /确\s*定/ }),
    )
    await waitFor(() => expect(mocks.evaluate).toHaveBeenCalled())
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('评估完成,新增 2 条告警'))
  })

  it('评估失败:toast 呈现后端错误且弹窗关闭', async () => {
    mocks.evaluate.mockRejectedValueOnce(new Error('boom'))
    renderPage(<AlertEventPage />, { permissions: ['alertEvent:evaluate'] })
    await waitFor(() => expect(screen.getByText('水温计-01')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /手\s*动\s*评\s*估/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('全部已读失败:错误 toast 且确认弹窗关闭', async () => {
    mocks.markAllRead.mockRejectedValueOnce(new Error('boom'))
    renderPage(<AlertEventPage />, { permissions: ['alertEvent:evaluate'] })
    await waitFor(() => expect(screen.getByText('水温计-01')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /全\s*部\s*已\s*读/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }))

    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('操作失败,请重试'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('无评估权限:手动评估入口不渲染', async () => {
    renderPage(<AlertEventPage />, { permissions: [] })
    await waitFor(() => expect(screen.getByText('水温计-01')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /手\s*动\s*评\s*估/ })).toBeNull()
  })
})

describe('告警记录页:推送重拉判定', () => {
  it('命中当前筛选的推送在防抖窗口后重拉列表', async () => {
    renderPage(<AlertEventPage />, { permissions: [] })
    await waitFor(() => expect(screen.getByText('水温计-01')).toBeTruthy())
    expect(mocks.list).toHaveBeenCalledTimes(1)

    await waitFor(() => expect(mocks.pushHandler).not.toBeNull())
    mocks.pushHandler?.({
      event: { baseId: 0, occurredAt: '2026-09-30 08:30:00', targetType: 'Sensor' },
    })

    // 500ms 防抖窗口后触发基线重拉
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2), { timeout: 3000 })
  })

  it('不命中筛选的推送不触发重拉', async () => {
    const { fireEvent } = await import('@testing-library/react')
    renderPage(<AlertEventPage />, { permissions: [] })
    await waitFor(() => expect(screen.getByText('水温计-01')).toBeTruthy())

    // 先把目标类型筛到"传感器"(即选即查会多一次取数),再推送"同步管道"事件 → 不命中即不重拉
    fireEvent.mouseDown(screen.getAllByRole('combobox')[0]!)
    await userEvent.click(await screen.findByTitle('传感器'))
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ targetType: 'Sensor' }),
        expect.anything(),
      ),
    )
    await waitFor(() => expect(mocks.pushHandler).not.toBeNull())

    mocks.pushHandler?.({
      event: { baseId: 0, occurredAt: '2026-09-30 08:30:00', targetType: 'Sync' },
    })
    await new Promise((r) => setTimeout(r, 900))
    expect(mocks.list).toHaveBeenCalledTimes(2)
  })
})
