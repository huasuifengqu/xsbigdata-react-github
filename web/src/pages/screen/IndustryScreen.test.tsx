import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderScreenPage } from '../../test/screen'
import { screenMocks, stubScreenDefaults } from '../../test/screenMock'

import { IndustryScreen } from './IndustryScreen'

/**
 * 产业大屏主页冒烟(mock 数据挂载不抛 + 关键读数出现在 DOM):
 * 外部面 useChart / xishanMap geo 以桩替(既定不测清单),只验面板标题、
 * 经营主体分布、天气条与七产业入口等文本读数。
 */

vi.mock('@/api/screen', async () => {
  const { INDUSTRY_META } = await import('@shared/domain/industries')
  const { screenApiStub } = await import('../../test/screenMock')
  return { INDUSTRY_META, screenApi: screenApiStub() }
})

vi.mock('@/hooks/useChart', () => ({
  useChart: () => ({ containerRef: () => {}, chartRef: { current: null } }),
}))

vi.mock('@/lib/xishanMap', () => ({
  registerXishanMap: () => Promise.resolve({ features: [] }),
}))

const OVERVIEW = {
  landProportions: [
    { town: '东风镇', area: 1200 },
    { town: '翠屏山农业示范区', area: 800 },
  ],
  industryAreas: [{ industry: '粮油', area: 3000 }],
  outputRankings: [{ industry: '粮油', outputValue: 900 }],
  entitiesDistribution: {
    byIndustry: [{ industry: '粮油', count: 12 }],
    byGeography: [{ geographyId: 1, name: '东风镇', industry: '粮油', count: 5 }],
  },
  entitiesStats: [{ entityType: '高新企业', count: 3 }],
}

beforeEach(() => {
  stubScreenDefaults()
})

describe('产业大屏主页:挂载冒烟', () => {
  it('总览与天气数据齐备:五面板标题 + 主体分布读数 + 七产业入口出现在 DOM', async () => {
    screenMocks.screenOverview.mockResolvedValue(OVERVIEW)

    await renderScreenPage('/screen/industry', <IndustryScreen />)

    // 经营主体分布读数(等待总览落定;滚动容器渲染两份内容,至少出现一次)
    expect((await screen.findAllByText('粮油(12)')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('东风镇').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('高新企业(家)').length).toBeGreaterThanOrEqual(1)

    // 天气条(移动5G标语 + 读数行)与 ScreenLayout 壳口号
    expect(await screen.findByText('移动5G+智慧农业')).toBeTruthy()
    expect(screen.getByText('无锡 多云 22.5°C · 湿度60% · 东南风')).toBeTruthy()
    expect(screen.getByText('重农务本,国之大纲')).toBeTruthy()

    // 左/右栏五个面板标题
    expect(screen.getByText('农用地分布(亩)')).toBeTruthy()
    expect(screen.getByText('产业面积(亩)')).toBeTruthy()
    expect(screen.getByText('产业产量(吨)')).toBeTruthy()
    expect(screen.getByText('经营主体信息')).toBeTruthy()
    expect(screen.getByText('产业产值排行(万)')).toBeTruthy()

    // 底部七产业入口图标(alt=产业名)与右上角工具入口
    expect(screen.getByAltText('粮油')).toBeTruthy()
    expect(screen.getByAltText('中药')).toBeTruthy()
    expect(screen.getByAltText('设备信息')).toBeTruthy()
    expect(screen.getByAltText('综合用电')).toBeTruthy()
  })

  it('天气接口失败静默:天气条不渲染,页面照常挂载', async () => {
    screenMocks.screenOverview.mockResolvedValue(OVERVIEW)
    screenMocks.weather.mockRejectedValueOnce(new Error('boom'))

    await renderScreenPage('/screen/industry', <IndustryScreen />)

    expect(await screen.findByText('产业产量(吨)')).toBeTruthy()
    expect(screen.queryByText('移动5G+智慧农业')).toBeNull()
  })

  it('总览缺席:面板呈现空态,挂载不抛', async () => {
    await renderScreenPage('/screen/industry', <IndustryScreen />)

    expect(await screen.findByText('农用地分布(亩)')).toBeTruthy()
    // 主体信息面板在数据缺席时保持加载占位
    expect(screen.getAllByText('加载中…').length).toBeGreaterThanOrEqual(1)
  })
})
