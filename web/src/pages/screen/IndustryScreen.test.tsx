import { fireEvent, screen, waitFor } from '@testing-library/react'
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

const captureChart = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/useChart', () => ({
  useChart: (option: unknown) => {
    captureChart(option)
    return { containerRef: () => {}, chartRef: { current: null } }
  },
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
  outputRankings: [{ industry: '粮油', outputValue: 900, year: 2021 }],
  entitiesDistribution: {
    byIndustry: [{ industry: '粮油', count: 12 }],
    byGeography: [{ geographyId: 1, name: '东风镇', industry: '粮油', count: 5 }],
  },
  entitiesStats: [{ entityType: '高新企业', count: 3 }],
}

beforeEach(() => {
  stubScreenDefaults()
  captureChart.mockClear()
  screenMocks.industryYields.mockResolvedValue([{ year: 2023, yield: 20, unit: '吨' }])
})

describe('产业大屏主页:挂载冒烟', () => {
  it('年报按实际年份显示，不补零，不把最新一条拼入标题，切换时单位跟随数据', async () => {
    const years = [2017, 2018, 2019, 2020, 2021, 2023]
    const values = [12609, 11561, 12986, 13537, 14521, 20]
    screenMocks.industryYields
      .mockResolvedValueOnce(years.map((year, i) => ({ year, yield: values[i], unit: '吨' })))
      .mockResolvedValueOnce([{ year: 2021, yield: 618, unit: '万枝' }])
      .mockResolvedValueOnce([])
    await renderScreenPage('/screen/industry', <IndustryScreen />)
    expect(await screen.findByText('产业产量(吨)')).toBeTruthy()
    expect(screen.queryByText(/2023 年/)).toBeNull()
    const line = captureChart.mock.calls.find(([o]) => o?.series?.[0]?.type === 'line')?.[0]
    expect(line.xAxis.data).toEqual(years.map(String))
    expect(line.series[0].data).toEqual(values)
    const select = screen.getByLabelText('产业产量分类')
    fireEvent.change(select, { target: { value: '花卉' } })
    expect(await screen.findByText('产业产量(万枝)')).toBeTruthy()
    expect(screenMocks.industryYields).toHaveBeenCalledWith('花卉', expect.anything())
    fireEvent.change(select, { target: { value: '中药' } })
    expect(await screen.findByText('产业产量')).toBeTruthy()
    expect(screen.queryByText('产业产量(万枝)')).toBeNull()
  })

  it('默认展示区级数据，按地区选择查询镇级面积', async () => {
    screenMocks.screenOverview.mockResolvedValue({
      ...OVERVIEW,
      areaRegions: [
        { geographyId: 8, name: '锡山区' },
        { geographyId: 19, name: '锡北镇' },
      ],
    })
    screenMocks.industryAreas.mockResolvedValue([{ industry: '粮油', area: 1916 }])
    await renderScreenPage('/screen/industry', <IndustryScreen />)
    const select = await screen.findByLabelText('产业面积地区')
    expect((select as HTMLSelectElement).value).toBe('8')
    fireEvent.change(select, { target: { value: '19' } })
    await waitFor(() =>
      expect(screenMocks.industryAreas).toHaveBeenCalledWith(expect.anything(), 19),
    )
  })
  it('按老库编码显示主体数，并提供暂停和播放', async () => {
    screenMocks.screenOverview.mockResolvedValue({
      ...OVERVIEW,
      entitiesStats: [{ entityType: 'COMPANY4', count: 271 }],
    })
    await renderScreenPage('/screen/industry', <IndustryScreen />)
    const count = await screen.findByText('271')
    const summary = screen.getByRole('group', { name: '经营主体分类汇总' })
    expect(summary.contains(count)).toBe(true)
    expect(summary.children).toHaveLength(6)
    expect(summary.closest('.auto-scroll-content')).toBeNull()
    expect(screen.getAllByText('东风镇')[0]?.closest('.auto-scroll-content')).toBeTruthy()
    const ticker = screen
      .getByRole('heading', { name: '粮油' })
      .closest('.auto-scroll-content') as HTMLElement
    expect(ticker.dataset.playback).toBe('running')
    fireEvent.mouseEnter(ticker)
    expect(ticker.dataset.playback).toBe('paused')
    fireEvent.mouseLeave(ticker)
    expect(ticker.dataset.playback).toBe('running')
    expect(screen.getByText('项')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '暂停经营主体信息' }))
    expect(ticker.dataset.playback).toBe('paused')
    expect(screen.getByRole('button', { name: '播放经营主体信息' })).toBeTruthy()
  })
  it('总览与天气数据齐备:五面板标题 + 主体分布读数 + 七产业入口出现在 DOM', async () => {
    screenMocks.screenOverview.mockResolvedValue(OVERVIEW)

    await renderScreenPage('/screen/industry', <IndustryScreen />)

    // 经营主体分布读数(等待总览落定;滚动容器渲染两份内容,至少出现一次)
    expect(await screen.findByRole('heading', { name: '粮油' })).toBeTruthy()
    expect(screen.getAllByText('东风镇').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('高新企业')).toHaveLength(1)

    // 天气条(移动5G标语 + 读数行)与 ScreenLayout 壳口号
    expect(await screen.findByText('移动5G+智慧农业')).toBeTruthy()
    expect(screen.getByText('无锡 多云 22.5°C · 湿度60% · 东南风')).toBeTruthy()
    expect(screen.getByText('重农务本,国之大纲')).toBeTruthy()

    // 左/右栏五个面板标题
    expect(screen.getByText('农用地分布(亩)')).toBeTruthy()
    expect(screen.getByText('产业面积(亩)')).toBeTruthy()
    expect(screen.getByText('产业产量(吨)')).toBeTruthy()
    expect(screen.getByText('经营主体信息')).toBeTruthy()
    expect(screen.getByText('2021年产业产值排行(万元)')).toBeTruthy()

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
