import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { renderScreenPage } from '../../test/screen'
import { screenMocks, stubScreenDefaults } from '../../test/screenMock'

import { ValveDialog } from './detail/dialogs'
import { IndustryDetailScreen } from './IndustryDetailScreen'

/**
 * 产业详情大屏冒烟(mock 数据挂载不抛 + 关键读数出现在 DOM):
 * useChart / useHlsPlayer / xishanMap 以桩替(既定不测清单),七个产业码各一条
 * 挂载用例(通用模板/种业系/粮油专用三条支线的面板差异各自断言),外加
 * 非法产业码重定向与粮油"无人农机"页签整幅代登两个分支。
 * 数据依赖断言一律 findBy/findAllBy 等待落定,静态标题用同步 getBy。
 */

vi.mock('@/api/screen', async () => {
  const { INDUSTRY_META } = await import('@shared/domain/industries')
  const { screenApiStub } = await import('../../test/screenMock')
  return { INDUSTRY_META, screenApi: screenApiStub() }
})

vi.mock('@/hooks/useChart', () => ({
  useChart: () => ({ containerRef: () => {}, chartRef: { current: null } }),
}))

vi.mock('@/hooks/useHlsPlayer', () => ({
  useHlsPlayer: () => ({
    videoRef: { current: null },
    error: null,
    autoplayBlocked: false,
    resume: () => {},
  }),
}))

vi.mock('@/lib/xishanMap', () => ({
  registerXishanMap: () => Promise.resolve({ features: [] }),
}))

beforeEach(() => {
  stubScreenDefaults()
})

/** 详情页统一装配:控制权限放开,读数行/历史曲线/远程控制随数据齐出。 */
async function renderDetail(type: string, industryFallback?: ReactElement) {
  return renderScreenPage(`/screen/industry/${type}`, <IndustryDetailScreen />, {
    permissions: ['controller:control'],
    industryFallback,
  })
}

describe('产业详情大屏:七产业码挂载冒烟', () => {
  it('liangyou(粮油专用):双统计表、打点页签和远程控制，不常驻历史曲线', async () => {
    await renderDetail('liangyou')

    // 地图与统计表加载后，粮油页仍为三栏。
    expect(await screen.findByText('该产业暂未配置农田底图(可到 贴图标定 页配置)')).toBeTruthy()
    expect((await screen.findAllByText('空气温度')).length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('历史数据曲线')).toBeNull()
    expect(await screen.findByText('移动5G+智慧农业')).toBeTruthy()
    expect(await screen.findByText('泵控器')).toBeTruthy()

    // 静态面板标题与打点页签条
    expect(screen.getByText('种植种类占比')).toBeTruthy()
    expect(screen.getByText('设备状态统计')).toBeTruthy()
    expect(screen.getByText('报警月统计')).toBeTruthy()
    expect(screen.getByText('环境实时数据')).toBeTruthy()
    expect(screen.getByText('水土数据月统计')).toBeTruthy()
    expect(screen.getByRole('button', { name: '物联设备分布' })).toBeTruthy()
  })

  it('liangyou 切"无人农机"页签:整幅代登 iframe 挂载', async () => {
    await renderDetail('liangyou')
    await screen.findByText('环境实时数据')

    await userEvent.click(screen.getByRole('button', { name: '无人农机' }))
    expect(await screen.findByText('刷新')).toBeTruthy()
    expect(await screen.findByTitle('无人农机监控')).toBeTruthy()
  })

  it('shucai(通用模板):左侧历史和读数，右侧监控和预测', async () => {
    screenMocks.industryYields.mockResolvedValue([{ year: 2021, yield: 6500, unit: '公斤' }])
    await renderDetail('shucai')

    expect(await screen.findByText('土壤温度')).toBeTruthy()
    expect(await screen.findByText('泵控器')).toBeTruthy()
    expect(screen.getByText('21.50')).toBeTruthy()
    expect(screen.getByText('种植种类占比')).toBeTruthy()
    expect(screen.getByText('环境实时数据')).toBeTruthy()
    expect(await screen.findByText('品种产量预测')).toBeTruthy()
    expect(screenMocks.industryYields).toHaveBeenCalledWith('蔬菜', expect.anything(), true)
    expect(screen.queryByText('设备状态统计')).toBeNull()
    expect(screen.getByText('历史数据曲线')).toBeTruthy()
    expect(screen.getByText('区域视频监控')).toBeTruthy()
  })

  it('chaguo(通用模板):挂载不抛,底图缺省占位可见', async () => {
    await renderDetail('chaguo')

    expect(await screen.findByText('该产业暂未配置农田底图(可到 贴图标定 页配置)')).toBeTruthy()
    expect(screen.getByText('种植种类占比')).toBeTruthy()
    expect(screen.getByText('品种产量预测')).toBeTruthy()
    expect(screenMocks.industryYields).toHaveBeenCalledWith('茶果', expect.anything(), true)
  })

  it('huahui(种业系):设备状态/报警月/历史曲线齐出,无产量预测', async () => {
    await renderDetail('huahui')

    expect(await screen.findByText('历史数据曲线')).toBeTruthy()
    expect(screen.getByText('土壤温度')).toBeTruthy()
    expect(screen.getByText('种植种类占比')).toBeTruthy()
    expect(screen.getByText('设备状态统计')).toBeTruthy()
    expect(screen.getByText('报警月统计')).toBeTruthy()
    expect(screen.queryByText(/品种产量预测/)).toBeNull()
  })

  it('shuichan(种业系):左栏标题落"养殖种类占比"', async () => {
    await renderDetail('shuichan')

    expect(await screen.findByText('养殖种类占比')).toBeTruthy()
    expect(await screen.findByText('土壤温度')).toBeTruthy()
    expect(screen.getByText('历史数据曲线')).toBeTruthy()
  })

  it('zhongye(种业系):读数行与历史曲线面板齐出', async () => {
    await renderDetail('zhongye')

    expect(await screen.findByText('土壤温度')).toBeTruthy()
    expect(await screen.findByText('泵控器')).toBeTruthy()
    expect(screen.getByText('历史数据曲线')).toBeTruthy()
  })

  it('zhongcaoyao(种业系):设备状态与报警月统计挂载不抛', async () => {
    await renderDetail('zhongcaoyao')

    expect(await screen.findByText('土壤温度')).toBeTruthy()
    expect(screen.getByText('设备状态统计')).toBeTruthy()
    expect(screen.getByText('报警月统计')).toBeTruthy()
  })

  it('非法产业码:重定向回产业大屏入口,详情不渲染', async () => {
    await renderDetail('buzhi', <div>产业入口占位</div>)

    expect(await screen.findByText('产业入口占位')).toBeTruthy()
    expect(screen.queryByText('土壤温度')).toBeNull()
  })
})

it('阀门弹窗下发停止指令后各刷新一次状态和历史', async () => {
  // jsdom 只需模拟打开状态，弹窗内请求仍走正常组件入口。
  const prototype = HTMLDialogElement.prototype
  const original = Object.getOwnPropertyDescriptor(prototype, 'showModal')
  Object.defineProperty(prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true
    },
  })
  onTestFinished(() => {
    if (original) Object.defineProperty(prototype, 'showModal', original)
    else Reflect.deleteProperty(prototype, 'showModal')
  })

  await renderScreenPage(
    '/screen/industry/liangyou',
    <ValveDialog deviceId={77} title="一号阀控制" onClose={vi.fn()} />,
    { permissions: ['controller:control'] },
  )
  const dialog = await screen.findByRole('dialog', { name: '一号阀控制' })
  await waitFor(() => {
    expect(screenMocks.valve).toHaveBeenCalledTimes(1)
    expect(screenMocks.valveCommands).toHaveBeenCalledTimes(1)
  })

  await userEvent.click(within(dialog).getByRole('button', { name: '停' }))

  await waitFor(() => {
    expect(screenMocks.valveCommand).toHaveBeenCalledOnce()
    expect(screenMocks.valveCommand).toHaveBeenCalledWith(77, 'AC-STOP')
    expect(screenMocks.valve).toHaveBeenCalledTimes(2)
    expect(screenMocks.valveCommands).toHaveBeenCalledTimes(2)
  })
})

it('按节点显示最新读数，切换节点或读数同步更新曲线，区域视频嵌入播放', async () => {
  const sensor = (id: number, name: string) => ({
    id,
    name,
    latest: 10,
    unit: '℃',
    time: '2026-12-14T07:30:00',
  })
  screenMocks.mapNodes.mockResolvedValue([
    { name: '气象站', sensors: [sensor(3, '雨量')] },
    { name: '蓝莓种植(土)', sensors: [sensor(1, '土壤温度7'), sensor(2, '土壤EC-7')] },
  ])
  await renderDetail('shucai')
  await screen.findByText('土壤EC-7')
  await waitFor(() => expect(screenMocks.sensorHistory).toHaveBeenCalledWith(2, expect.anything()))
  expect(screen.queryByText('雨量')).toBeNull()
  expect(screen.getByLabelText('北摄像机').tagName).toBe('VIDEO')
  await userEvent.click(screen.getByRole('button', { name: '土壤温度7' }))
  await waitFor(() => expect(screenMocks.sensorHistory).toHaveBeenCalledWith(1, expect.anything()))
  await userEvent.selectOptions(screen.getByLabelText('监测节点'), '气象站')
  await screen.findByText('雨量')
  expect(screen.queryByText('土壤温度7')).toBeNull()
  await waitFor(() => expect(screenMocks.sensorHistory).toHaveBeenCalledWith(3, expect.anything()))
})

it('只有查看权限时仍可看设备状态，不能发送控制命令', async () => {
  await renderScreenPage('/screen/industry/shucai', <IndustryDetailScreen />, {
    permissions: ['screen:view'],
  })
  await screen.findByText('泵控器')
  expect(screen.getByText('只读')).toBeTruthy()
  expect(screen.queryByRole('button', { name: '打开' })).toBeNull()
})
