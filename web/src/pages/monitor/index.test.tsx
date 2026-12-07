import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '../../test/ui'
import { HistoryPanel } from '../screen/detail/HistoryPanel'

import { MonitorPage } from './index'

/**
 * 监控中心直测(外部 SDK 面 useChart/useHlsPlayer 以桩替,既定不测清单):
 * 默认节点选择与节点切换、摄像机清单与播放弹窗、阀门指令二次确认状态机、
 * 历史曲线联动与空/错态、可控设备空态。
 */

const mocks = vi.hoisted(() => ({
  mapNodes: vi.fn(),
  cameras: vi.fn(),
  controlDevices: vi.fn(),
  sensorHistory: vi.fn(),
  valveCommand: vi.fn(),
  valve: vi.fn(),
  valveCommands: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/api/devices', () => ({
  devicesApi: { cameras: { list: mocks.cameras } },
}))

vi.mock('@/api/device-monitoring', () => ({
  deviceMonitoringApi: {
    mapNodes: mocks.mapNodes,
    controlDevices: mocks.controlDevices,
    sensorHistory: mocks.sensorHistory,
    valveCommand: mocks.valveCommand,
  },
}))

vi.mock('@/api/screen', () => ({
  screenApi: {
    industryScreen: {
      sensorHistory: mocks.sensorHistory,
      valve: mocks.valve,
      valveCommands: mocks.valveCommands,
    },
  },
}))

vi.mock('@/hooks/useChart', () => ({
  useChart: () => ({ containerRef: () => {}, chartRef: { current: null } }),
}))

vi.mock('@/hooks/useHlsPlayer', () => ({
  useHlsPlayer: () => ({
    videoRef: { current: null },
    error: null,
    autoplayBlocked: false,
    resume: vi.fn(),
  }),
}))

vi.mock('@/stores/toast', () => ({
  toast: { success: mocks.success, warning: mocks.warning, error: mocks.error },
}))

const NODES = [
  {
    name: '一号塘',
    lng: 120.1,
    lat: 31.2,
    sensors: [
      {
        id: 101,
        name: '水温计',
        className: '水温',
        unit: '℃',
        latest: 24.5,
        time: '2026-09-30T08:00:00',
        online: 'Online',
      },
    ],
  },
  {
    name: '二号田',
    lng: 120.2,
    lat: 31.3,
    sensors: [
      {
        id: 102,
        name: '土壤墒情',
        className: '墒情',
        unit: '%',
        latest: null,
        time: null,
        online: 'Offline',
      },
    ],
  },
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.mapNodes.mockResolvedValue(NODES)
  mocks.cameras.mockResolvedValue({
    items: [
      { id: 1, name: '塘口北', videoUrl: 'http://media/live.m3u8' },
      { id: 2, name: '园区南', videoUrl: null },
    ],
    total: 2,
  })
  mocks.controlDevices.mockResolvedValue([
    { id: 9, name: '泵控器', plotName: '一号塘', onOff: false },
  ])
  mocks.sensorHistory.mockResolvedValue({ unit: '℃', points: [] })
  mocks.valveCommand.mockResolvedValue({ id: 9, state: 'pending', stateLabel: '待派发' })
  mocks.valve.mockResolvedValue({
    pending: true,
    state: 'pending',
    stateLabel: '待派发',
    activeCommandId: 9,
  })
  mocks.valveCommands.mockResolvedValue([
    { id: 8, actOrder: 'AC-CLOSE', stateLabel: '已执行', createTime: '2026-09-30T08:00:00' },
  ])
})

describe('监控中心:节点与读数', () => {
  it('监控中心与大屏的同一传感器共用正在进行的历史请求', async () => {
    const pending = Promise.withResolvers<{ unit: string; points: [] }>()
    mocks.sensorHistory.mockReturnValue(pending.promise)

    renderPage(
      <>
        <MonitorPage />
        <HistoryPanel sensorId={101} name="水温" unit="℃" />
      </>,
    )

    await screen.findByText('水温计')
    expect(mocks.sensorHistory).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByText('水温计'))
    expect(await screen.findByText('历史曲线:水温计')).toBeTruthy()
    await act(async () => pending.resolve({ unit: '℃', points: [] }))
    expect(mocks.sensorHistory).toHaveBeenCalledTimes(1)
    expect(mocks.sensorHistory).toHaveBeenCalledWith(101, expect.anything())
  })

  it('默认选中第一个有读数的节点,读数行含数值/单位/在线状态', async () => {
    renderPage(<MonitorPage />, { permissions: ['controller:control'] })

    await waitFor(() => expect(screen.getByText('水温计')).toBeTruthy())
    expect(screen.getByText('24.50')).toBeTruthy()
    expect(screen.getByText('在线')).toBeTruthy()
    // 节点页签齐全(一号塘同时出现在可控设备的地块名里)
    expect(screen.getAllByText('一号塘').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('二号田')).toBeTruthy()
  })

  it('点击节点页签切换读数表', async () => {
    renderPage(<MonitorPage />, { permissions: ['controller:control'] })
    await waitFor(() => expect(screen.getByText('水温计')).toBeTruthy())

    await userEvent.click(screen.getByText('二号田'))
    await waitFor(() => expect(screen.getByText('土壤墒情')).toBeTruthy())
    expect(screen.getByText('离线')).toBeTruthy()
    expect(screen.queryByText('水温计')).toBeNull()
  })

  it('点击读数行联动历史曲线,无数据呈现空态文案', async () => {
    renderPage(<MonitorPage />, { permissions: ['controller:control'] })
    await waitFor(() => expect(screen.getByText('水温计')).toBeTruthy())

    await userEvent.click(screen.getByText('水温计'))
    expect(await screen.findByText('历史曲线:水温计')).toBeTruthy()
    expect(await screen.findByText('暂无历史数据')).toBeTruthy()
    expect(mocks.sensorHistory).toHaveBeenCalledWith(101, expect.anything())
  })

  it('节点读数加载失败:读数卡降级为错误提示', async () => {
    mocks.mapNodes.mockRejectedValueOnce(new Error('boom'))
    renderPage(<MonitorPage />, { permissions: ['controller:control'] })
    expect(await screen.findByText('节点读数加载失败')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: '重试：节点读数加载失败' }))
    expect(await screen.findByText('水温计')).toBeTruthy()
    expect(screen.getByText(/最后刷新/)).toBeTruthy()
    const refresh = screen.getByRole<HTMLButtonElement>('button', { name: '刷新读数' })
    await waitFor(() => expect(refresh.disabled).toBe(false))
    await userEvent.click(refresh)
    await waitFor(() => expect(mocks.mapNodes).toHaveBeenCalledTimes(3))
  })
})

describe('监控中心:视频监控', () => {
  it('仅列出已配置拉流地址的摄像机;点击打开实时视频弹窗', async () => {
    renderPage(<MonitorPage />, { permissions: ['controller:control'] })
    await waitFor(() => expect(screen.getByText('塘口北')).toBeTruthy())
    expect(screen.queryByText('园区南')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /塘口北/ }))
    expect(await screen.findByText('实时视频')).toBeTruthy()
  })

  it('无可用拉流地址时给出空态文案', async () => {
    mocks.cameras.mockResolvedValue({
      items: [{ id: 3, name: '仓库口', videoUrl: null }],
      total: 1,
    })
    renderPage(<MonitorPage />, { permissions: ['controller:control'] })
    expect(await screen.findByText('暂无已配置拉流地址的摄像机')).toBeTruthy()
  })

  it('摄像机和控制设备失败各自呈现重试入口，成功空态不会提前出现', async () => {
    mocks.cameras.mockRejectedValueOnce(new Error('offline'))
    mocks.controlDevices.mockRejectedValueOnce(new Error('offline'))
    renderPage(<MonitorPage />)
    const retryCameras = await screen.findByRole('button', { name: '重试：摄像机列表加载失败' })
    const retryControllers = await screen.findByRole('button', {
      name: '重试：控制设备列表加载失败',
    })
    expect(screen.queryByText('暂无已配置拉流地址的摄像机')).toBeNull()
    expect(screen.queryByText('暂无可控设备')).toBeNull()
    await userEvent.click(retryCameras)
    expect(await screen.findByText('塘口北')).toBeTruthy()
    await userEvent.click(retryControllers)
    expect(await screen.findByText('泵控器')).toBeTruthy()
  })
})

describe('监控中心:设备远程控制', () => {
  it('阀门指令先确认后下发:开阀走 AC-OPEN', async () => {
    renderPage(<MonitorPage />, { permissions: ['controller:control'] })
    await waitFor(() => expect(screen.getByText('泵控器')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: '开' }))
    expect(await screen.findByText(/确认向「泵控器」下发开阀指令/)).toBeTruthy()
    expect(mocks.valveCommand).not.toHaveBeenCalled()

    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*认\s*开\s*阀/ }))
    await waitFor(() => expect(mocks.valveCommand).toHaveBeenCalledWith(9, 'AC-OPEN'))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('控制命令已提交'))
    await waitFor(() => expect(mocks.controlDevices).toHaveBeenCalledTimes(2))
  })

  it('关阀走 AC-CLOSE,确认文案随动作切换', async () => {
    renderPage(<MonitorPage />, { permissions: ['controller:control'] })
    await waitFor(() => expect(screen.getByText('泵控器')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: '关' }))
    expect(await screen.findByText(/下发关阀指令/)).toBeTruthy()
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*认\s*关\s*阀/ }))
    await waitFor(() => expect(mocks.valveCommand).toHaveBeenCalledWith(9, 'AC-CLOSE'))
  })

  it('指令下发失败:确认弹窗内呈现错误且不关闭,可重试', async () => {
    // 页面级 isError Alert 会被 Modal 遮挡,失败反馈必须落在弹窗内
    mocks.valveCommand.mockRejectedValueOnce(new Error('boom'))
    renderPage(<MonitorPage />, { permissions: ['controller:control'] })
    await waitFor(() => expect(screen.getByText('泵控器')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: '开' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*认\s*开\s*阀/ }))

    // 非 ApiError 走兜底文案(不裸抛 Error.message);弹窗内与页面级兜底 Alert 并存,取弹窗内那份断言
    const dlg = await screen.findByRole('dialog')
    await within(dlg).findByText('操作失败,请重试')
    expect(within(dlg).getByText(/确认向「泵控器」下发开阀指令/)).toBeTruthy()
    expect(
      (within(dlg).getByRole('button', { name: /确\s*认\s*开\s*阀/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(false)
  })

  it('无 controller:control 权限:不渲染开/关入口', async () => {
    renderPage(<MonitorPage />, { permissions: [] })
    await waitFor(() => expect(screen.getByText('泵控器')).toBeTruthy())
    expect(screen.queryByRole('button', { name: '开' })).toBeNull()
    expect(screen.queryByRole('button', { name: '关' })).toBeNull()
    expect(screen.queryByRole('button', { name: '状态与历史' })).toBeNull()
    expect(mocks.valve).not.toHaveBeenCalled()
  })

  it('具备大屏查看权限时，下发成功后展示活动命令和历史', async () => {
    renderPage(<MonitorPage />, { permissions: ['controller:control', 'screen:view'] })
    await userEvent.click(await screen.findByRole('button', { name: '开' }))
    await userEvent.click(screen.getByRole('button', { name: /确\s*认\s*开\s*阀/ }))
    const panel = await screen.findByRole('dialog', { name: '泵控器 · 阀门状态与历史' })
    expect(await within(panel).findByText('命令 9 · 待派发')).toBeTruthy()
    expect(await within(panel).findByText('已执行')).toBeTruthy()
  })

  it('暂无可控设备时空态呈现', async () => {
    mocks.controlDevices.mockResolvedValue([])
    renderPage(<MonitorPage />, { permissions: ['controller:control'] })
    expect(await screen.findByText('暂无可控设备')).toBeTruthy()
  })
})
