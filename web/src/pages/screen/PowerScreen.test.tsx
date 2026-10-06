import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderScreenPage } from '../../test/screen'
import { screenMocks, stubScreenDefaults } from '../../test/screenMock'

import { PowerScreen } from './PowerScreen'

/**
 * 综合用电大屏冒烟(mock 数据挂载不抛 + 关键读数出现在 DOM):
 * useChart / useTMap 以桩替(既定不测清单),只验指标卡、面板标题与
 * 老 BI 报警列表的文本读数及错误降级文案。
 */

vi.mock('@/api/screen', async () => {
  const { INDUSTRY_META } = await import('@shared/domain/industries')
  const { screenApiStub } = await import('../../test/screenMock')
  return { INDUSTRY_META, screenApi: screenApiStub() }
})

vi.mock('@/hooks/useChart', () => ({
  useChart: () => ({ containerRef: () => {}, chartRef: { current: null } }),
}))

vi.mock('@/hooks/useTMap', () => ({
  useTMap: () => ({
    containerRef: { current: null },
    mapRef: { current: null },
    error: null,
    ready: false,
  }),
}))

const ALARM_ROW = {
  stationName: '西山变',
  channelName: '通道A',
  deviceName: '1#主变',
  logTime: '2026-09-01 10:00:00',
}

beforeEach(() => {
  stubScreenDefaults()
})

describe('综合用电大屏:挂载冒烟', () => {
  it('演示指标卡 + 五面板标题 + 报警表格读数出现在 DOM', async () => {
    screenMocks.powerAlarms.mockResolvedValue([ALARM_ROW])

    await renderScreenPage('/screen/power', <PowerScreen />)

    // 老 BI 报警表格:表头 + 行读数(logTime 经 formatDate 落 YYYY-MM-DD),先等报警行落定
    expect(await screen.findByText('西山变')).toBeTruthy()
    expect(screen.getByText('厂站')).toBeTruthy()
    expect(screen.getByText('通道A')).toBeTruthy()
    expect(screen.getByText('1#主变')).toBeTruthy()
    expect(screen.getByText('2026-09-01')).toBeTruthy()
    expect(screen.getByText('演示数据')).toBeTruthy()

    // 天气条与左/右栏面板标题
    expect(await screen.findByText('移动5G+智慧农业')).toBeTruthy()
    expect(screen.getByText('月度用电量(kWh)')).toBeTruthy()
    expect(screen.getByText('电压曲线(kV)')).toBeTruthy()
    expect(screen.getByText('负载变化(kW)')).toBeTruthy()
    expect(screen.getByText('容需分析')).toBeTruthy()
    expect(screen.getByText('报警信息')).toBeTruthy()

    // 指标卡读数(演示数据)
    expect(screen.getByText('安全运行天数')).toBeTruthy()
    expect(screen.getByText('88')).toBeTruthy()
    expect(screen.getByText('100%')).toBeTruthy()
  })

  it('老 BI 报警接口失败:降级为错误提示,页面其余部分照常挂载', async () => {
    screenMocks.powerAlarms.mockRejectedValueOnce(new Error('boom'))

    await renderScreenPage('/screen/power', <PowerScreen />)

    expect(await screen.findByText('老 BI 接口暂不可用,请稍后重试')).toBeTruthy()
    expect(screen.getByText('月度用电量(kWh)')).toBeTruthy()
  })
})
