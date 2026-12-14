import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '../../test/ui'

import { WorkbenchPage } from './index'

/**
 * 工作台页直测(审查 M-A2 补同位测试):
 * 指标卡数据→数值映射、图表数据→option 映射与空态、产业切换重拉、
 * 实时读数级联默认值/地块过滤/数值格式化与空态、公告列表与详情弹窗。
 * 外部 SDK 面 useChart 以桩替并捕获 option(既定不测清单:图表渲染本身)。
 */

const mocks = vi.hoisted(() => ({
  useChart: vi.fn(),
  outputRankings: vi.fn(),
  industryAreas: vi.fn(),
  industryYields: vi.fn(),
  deviceStatus: vi.fn(),
  mapNodes: vi.fn(),
  alarmMonthly: vi.fn(),
  camerasList: vi.fn(),
  alertsList: vi.fn(),
  plotsItems: vi.fn(),
  plantsList: vi.fn(),
  basesItems: vi.fn(),
  noticesGet: vi.fn(),
}))

vi.mock('@/hooks/useChart', () => ({ useChart: mocks.useChart }))

vi.mock('@/api/screen', () => ({
  screenApi: {
    statistics: {
      outputRankings: mocks.outputRankings,
      industryAreas: mocks.industryAreas,
      industryYields: mocks.industryYields,
    },
    industryScreen: {
      deviceStatus: mocks.deviceStatus,
      mapNodes: mocks.mapNodes,
      alarmMonthly: mocks.alarmMonthly,
    },
  },
}))

vi.mock('@/api/devices', () => ({
  devicesApi: {
    cameras: { list: mocks.camerasList },
    alerts: { list: mocks.alertsList },
    plots: { items: mocks.plotsItems },
  },
}))

vi.mock('@/api/census', () => ({ censusApi: { plants: { list: mocks.plantsList } } }))

vi.mock('@/api/archives', () => ({ archivesApi: { bases: { items: mocks.basesItems } } }))

vi.mock('@/api/admin', () => ({
  adminApi: { settings: { notices: { get: mocks.noticesGet, save: vi.fn() } } },
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useChart.mockImplementation(() => ({
    containerRef: () => {},
    chartRef: { current: null },
  }))
  mocks.outputRankings.mockResolvedValue([
    { industry: '粮油', outputValue: 12 },
    { industry: '蔬菜', outputValue: 8 },
  ])
  mocks.industryAreas.mockResolvedValue([{ industry: '粮油', area: 100 }])
  // 年度产量来自独立产业年报
  mocks.industryYields.mockResolvedValue([
    { year: 2024, yield: 3.2, unit: '吨' },
    { year: 2025, yield: 4.1, unit: '吨' },
  ])
  mocks.deviceStatus.mockResolvedValue({
    sensorOnline: 10,
    sensorOffline: 5,
    controllerOnline: 3,
    controllerOffline: 2,
  })
  mocks.camerasList.mockResolvedValue({ items: [], total: 7 })
  mocks.alertsList.mockResolvedValue({ items: [], total: 4 })
  mocks.plantsList.mockResolvedValue({ items: [], total: 9 })
  mocks.basesItems.mockResolvedValue([
    { id: 10, name: '东园' },
    { id: 11, name: '西园' },
  ])
  mocks.plotsItems.mockResolvedValue([{ id: 1, name: '一号塘', baseId: 10 }])
  mocks.mapNodes.mockResolvedValue([
    {
      name: '一号塘节点',
      plotName: '一号塘',
      sensors: [
        { id: 1, name: '水温', latest: 25.5, unit: '℃' },
        { id: 2, name: 'pH', latest: null, unit: '' },
      ],
    },
  ])
  mocks.alarmMonthly.mockResolvedValue([{ month: '2026-09', count: 3 }])
  mocks.noticesGet.mockResolvedValue([
    { title: '系统平台v1.2版本发布', content: '本次发布修复若干问题', date: '2026-09-14' },
  ])
})

/** useChart 桩捕获的 option 形态(只声明断言用到的字段;数据未就绪时为 null)。 */
type CapturedOption = {
  xAxis?: { data?: unknown[] }
  yAxis?: { data?: unknown[] }
  series?: { data?: unknown[]; type?: string }[]
} | null

/** useChart 桩捕获的全部 option(按渲染顺序)。 */
const capturedOptions = () => mocks.useChart.mock.calls.map((c) => c[0]) as CapturedOption[]

describe('工作台:指标卡', () => {
  it('数据到数值映射:设备=在线+离线之和,视频/报警/品种取 total', async () => {
    renderPage(<WorkbenchPage />)
    await waitFor(() => expect(screen.getByText('15')).toBeTruthy()) // 感知设备 10+5
    expect(screen.getByText('5')).toBeTruthy() // 控制设备 3+2
    expect(screen.getByText('7')).toBeTruthy() // 视频数量
    expect(screen.getByText('4')).toBeTruthy() // 触发报警
    expect(screen.getByText('9')).toBeTruthy() // 作物品种数量
  })

  it('统计查询失败可重试，刷新成功后的真实零值正常显示', async () => {
    mocks.alertsList.mockRejectedValueOnce(new Error('offline'))
    mocks.alertsList.mockResolvedValue({ items: [], total: 0 })
    renderPage(<WorkbenchPage />)
    const retry = await screen.findByRole('button', { name: '重试加载触发报警' })
    expect(screen.queryByText('0')).toBeNull()
    await userEvent.click(retry)
    expect(await screen.findByText('0')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '重试加载触发报警' })).toBeNull()
  })
})

describe('工作台:图表 option 映射与空态', () => {
  it('排行数据映射进 option:类目轴=产业序、series=产值并逐条配色', async () => {
    renderPage(<WorkbenchPage />)
    await waitFor(() => {
      expect(capturedOptions().some((o) => Array.isArray(o?.yAxis?.data))).toBe(true)
    })
    const rank = capturedOptions().find((o) => Array.isArray(o?.yAxis?.data))
    expect(rank?.yAxis?.data).toEqual(['粮油', '蔬菜'])
    expect(rank?.series?.[0]?.data).toEqual([
      { value: 12, itemStyle: { color: expect.any(String) } },
      { value: 8, itemStyle: { color: expect.any(String) } },
    ])
  })

  it('产业面积空数据 → 图表区呈现"暂无数据"空态', async () => {
    mocks.industryAreas.mockResolvedValue([])
    renderPage(<WorkbenchPage />)
    // 其余三图均有数据,最终仅面积图呈空态
    await waitFor(() => expect(screen.getAllByText('暂无数据')).toHaveLength(1))
  })

  it('没有有效年报时展示空态', async () => {
    mocks.industryYields.mockResolvedValue([])
    renderPage(<WorkbenchPage />)
    expect(await screen.findByText('暂无年度产量数据')).toBeTruthy()
  })

  it('近 12 月报警全零 → 设备运行状态空态', async () => {
    mocks.alarmMonthly.mockResolvedValue([
      { month: '2026-08', count: 0 },
      { month: '2026-09', count: 0 },
    ])
    renderPage(<WorkbenchPage />)
    expect(await screen.findByText('近 12 月无报警记录')).toBeTruthy()
  })

  it('月度报警请求失败可重试，成功返回空数组进入空态', async () => {
    mocks.alarmMonthly.mockRejectedValueOnce(new Error('offline'))
    mocks.alarmMonthly.mockResolvedValue([])
    renderPage(<WorkbenchPage />)
    expect(await screen.findByText('月度报警加载失败')).toBeTruthy()
    expect(screen.queryByText('近 12 月无报警记录')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: '重试：月度报警加载失败' }))
    expect(await screen.findByText('近 12 月无报警记录')).toBeTruthy()
  })
})

describe('工作台:产业产量图', () => {
  it('默认"粮油"拉取年趋势,切换产业后按新产业重拉', async () => {
    renderPage(<WorkbenchPage />)
    await waitFor(() =>
      expect(mocks.industryYields).toHaveBeenCalledWith('粮油', expect.anything()),
    )
    // 产业下拉 = 页面文档序第一个 combobox(左栏三图只有产量图带选择器)
    fireEvent.mouseDown(screen.getAllByRole('combobox')[0]!)
    await userEvent.click(await screen.findByTitle('水产'))
    await waitFor(() =>
      expect(mocks.industryYields).toHaveBeenCalledWith('水产', expect.anything()),
    )
  })

  it('年产量画柱图而非折线', async () => {
    renderPage(<WorkbenchPage />)
    await waitFor(() => {
      expect(capturedOptions().some((o) => o?.series?.[0]?.type === 'bar')).toBe(true)
    })
    const yieldOption = capturedOptions().find((o) => o?.xAxis?.data?.includes('2025'))
    expect(yieldOption?.series?.[0]?.type).toBe('bar')
  })
})

describe('工作台:实时监控读数', () => {
  it('默认基地=首项,以 baseId+maxAgeHours=0 拉读数,latest 为空的传感器不渲染', async () => {
    renderPage(<WorkbenchPage />)
    await waitFor(() =>
      expect(mocks.mapNodes).toHaveBeenCalledWith(
        { baseId: 10, maxAgeHours: 0 },
        expect.anything(),
      ),
    )
    expect(await screen.findByText('水温')).toBeTruthy()
    expect(screen.getByText('25.50')).toBeTruthy() // <100 保留两位小数
    expect(screen.getByText('℃')).toBeTruthy()
    expect(screen.getByTitle('一号塘节点')).toBeTruthy() // 节点名收进行 title
    expect(screen.queryByText('pH')).toBeNull() // latest=null 被过滤
  })

  it('所选地块无读数 → 空态文案', async () => {
    mocks.mapNodes.mockResolvedValue([])
    renderPage(<WorkbenchPage />)
    expect(await screen.findByText('所选地块暂无传感器读数')).toBeTruthy()
  })
})

describe('工作台:园区公告', () => {
  it('公告列表渲染标题与日期,点击弹正文详情', async () => {
    renderPage(<WorkbenchPage />)
    const title = await screen.findByText('系统平台v1.2版本发布')
    expect(screen.getByText('2026-09-14')).toBeTruthy()
    await userEvent.click(title)
    expect(await screen.findByText('本次发布修复若干问题')).toBeTruthy()
  })

  it('无公告 → 空态文案', async () => {
    mocks.noticesGet.mockResolvedValue([])
    renderPage(<WorkbenchPage />)
    expect(await screen.findByText('暂无公告')).toBeTruthy()
  })
})
