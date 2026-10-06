import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderScreenPage } from '../../test/screen'
import { screenMocks, stubScreenDefaults } from '../../test/screenMock'

import { DeviceInfoScreen } from './DeviceInfoScreen'

/**
 * 设备信息大屏冒烟(mock 数据挂载不抛 + 关键读数出现在 DOM):
 * useChart / useTMap 以桩替(既定不测清单),只验设备状态/历史/报警/实时
 * 四面板的标题与实时表读数、行过滤及错误降级文案。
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

beforeEach(() => {
  stubScreenDefaults()
  screenMocks.collectPoints.mockResolvedValue([
    { title: '一号园区', data: [{ deviceId: 11, name: '采集器A', lon: 120.1, lat: 31.2 }] },
  ])
  screenMocks.history.mockResolvedValue({
    ColumnNames: ['09-29 08:00', '09-29 09:00'],
    Rows: [{ SurveyName: '空气温度#1', Data: [21.5, 22.1] }],
  })
  screenMocks.warnings.mockResolvedValue([
    { SensorName: '土壤湿度', WarnsCount: 2, ErroMessage: null },
  ])
})

describe('设备信息大屏:挂载冒烟', () => {
  it('采集点就绪后默认选中首个:四面板标题 + 实时表读数出现在 DOM', async () => {
    screenMocks.realtime.mockResolvedValue([
      {
        SurveyName: '空气温度',
        Value: 24.5,
        Unit: '℃',
        UpdateTime: '2026-09-30T08:00:00',
      },
      {
        SurveyName: '本地远程',
        Value: 1,
        Unit: null,
        UpdateTime: '2026-09-30T08:00:00',
      },
    ])

    await renderScreenPage('/screen/device', <DeviceInfoScreen />)

    // 实时表读数先落定(依赖采集点选中 + 实时接口两跳):'本地远程'行被过滤,
    // 上报时间经 formatDateTime 落 YYYY-MM-DD HH:mm
    expect(await screen.findByText('空气温度')).toBeTruthy()
    expect(screen.getByText('24.5')).toBeTruthy()
    expect(screen.getByText('℃')).toBeTruthy()
    expect(screen.getByText('2026-09-30 08:00')).toBeTruthy()
    expect(screen.queryByText('本地远程')).toBeNull()

    // 天气条与四面板标题
    expect(await screen.findByText('移动5G+智慧农业')).toBeTruthy()
    expect(screen.getByText('设备状态统计')).toBeTruthy()
    expect(screen.getByText('历史数据曲线')).toBeTruthy()
    expect(screen.getByText('报警统计')).toBeTruthy()
    expect(screen.getByText('实时数据')).toBeTruthy()
  })

  it('实时数据接口失败:右栏降级为错误提示', async () => {
    screenMocks.realtime.mockRejectedValueOnce(new Error('boom'))

    await renderScreenPage('/screen/device', <DeviceInfoScreen />)

    expect(await screen.findByText('农联网平台暂不可用,请稍后重试')).toBeTruthy()
    expect(screen.getByText('实时数据')).toBeTruthy()
  })
})
