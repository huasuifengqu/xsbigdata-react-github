import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FarmlandCalibratePage } from './index'

import { renderPage } from '../../../test/ui'

/**
 * 贴图标定页直测(外部 SDK 面 useChart/xishanMap 以桩替,既定不测清单):
 * 锚点清单渲染与空态、四角经纬度回显、保存前完整性校验与保存载荷。
 */

const mocks = vi.hoisted(() => ({
  farmlandConfigGet: vi.fn(),
  farmlandConfigSave: vi.fn(),
  mapNodes: vi.fn(),
  mapPoints: vi.fn(),
  registerXishanMap: vi.fn(),
}))

vi.mock('@/api/admin', () => ({
  FARMLAND_INDUSTRIES: ['蔬菜', '水产'],
  adminApi: {
    industryScreen: {
      farmlandConfig: {
        get: mocks.farmlandConfigGet,
        save: mocks.farmlandConfigSave,
      },
      mapNodes: mocks.mapNodes,
      mapPoints: mocks.mapPoints,
    },
  },
}))

vi.mock('@/lib/xishanMap', () => ({
  registerXishanMap: mocks.registerXishanMap,
}))

vi.mock('@/hooks/useChart', () => ({
  useChart: () => ({ containerRef: () => {}, chartRef: { current: null } }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.registerXishanMap.mockResolvedValue({ type: 'FeatureCollection', features: [] })
  mocks.farmlandConfigGet.mockResolvedValue({
    image: null,
    bounds: [120.1, 31.2, 120.9, 31.8],
    blocks: null,
  })
  mocks.mapNodes.mockResolvedValue([
    { name: '一号塘', lng: 120.2, lat: 31.3, sensors: [{ id: 1 }, { id: 2 }] },
  ])
  mocks.mapPoints.mockResolvedValue([
    { name: '塘口北相机', lng: 120.3, lat: 31.4, category: 'camera' },
  ])
  mocks.farmlandConfigSave.mockResolvedValue(null)
})

describe('贴图标定页:锚点与回显', () => {
  it('地图注册后装载锚点:节点带传感器计数,摄像机单列', async () => {
    renderPage(<FarmlandCalibratePage />)

    // 锚点行文案带标记前缀("● 节点名"/"▲ 相机名")
    await waitFor(() => expect(screen.getByText(/一号塘/)).toBeTruthy())
    expect(screen.getByText(/2 传感器/)).toBeTruthy()
    expect(screen.getByText(/塘口北相机/)).toBeTruthy()
    expect(screen.getByText('摄像机')).toBeTruthy()
  })

  it('无锚点产业呈现空态文案', async () => {
    mocks.mapNodes.mockResolvedValue([])
    mocks.mapPoints.mockResolvedValue([])
    renderPage(<FarmlandCalibratePage />)

    expect(await screen.findByText('该产业暂无设备锚点')).toBeTruthy()
  })

  it('已存四角经纬度回显到数字输入', async () => {
    renderPage(<FarmlandCalibratePage />)
    await waitFor(() => expect(screen.getByDisplayValue('120.1000')).toBeTruthy(), {
      timeout: 3000,
    })
    expect(screen.getByDisplayValue('31.2000')).toBeTruthy()
    expect(screen.getByDisplayValue('120.9000')).toBeTruthy()
    expect(screen.getByDisplayValue('31.8000')).toBeTruthy()
  })
})

describe('贴图标定页:保存', () => {
  it('四角未填完整:就地警示且不发请求', async () => {
    mocks.farmlandConfigGet.mockResolvedValue({ image: null, bounds: null, blocks: null })
    renderPage(<FarmlandCalibratePage />)
    await waitFor(() => expect(screen.getByRole('button', { name: /保\s*存/ })).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /保\s*存/ }))
    expect(await screen.findByText('请先填写完整的四角经纬度')).toBeTruthy()
    expect(mocks.farmlandConfigSave).not.toHaveBeenCalled()
  })

  it('四角完整:按当前产业提交 bounds 载荷并提示成功', async () => {
    renderPage(<FarmlandCalibratePage />)
    await waitFor(() => expect(screen.getByDisplayValue('120.1000')).toBeTruthy(), {
      timeout: 3000,
    })

    await userEvent.click(screen.getByRole('button', { name: /保\s*存/ }))
    await waitFor(() =>
      expect(mocks.farmlandConfigSave).toHaveBeenCalledWith({
        industry: '蔬菜',
        bounds: [120.1, 31.2, 120.9, 31.8],
      }),
    )
    expect(await screen.findByText(/已保存,刷新产业子页即可看到效果/)).toBeTruthy()
  })

  it('补填缺失角点后可保存(从空配置起步)', async () => {
    mocks.farmlandConfigGet.mockResolvedValue({ image: null, bounds: null, blocks: null })
    renderPage(<FarmlandCalibratePage />)
    await waitFor(() => expect(screen.getAllByRole('spinbutton').length).toBe(4))

    const spins = screen.getAllByRole('spinbutton')
    await userEvent.type(spins[0]!, '120.1')
    await userEvent.type(spins[1]!, '31.2')
    await userEvent.type(spins[2]!, '120.9')
    await userEvent.type(spins[3]!, '31.8')

    await userEvent.click(screen.getByRole('button', { name: /保\s*存/ }))
    await waitFor(() =>
      expect(mocks.farmlandConfigSave).toHaveBeenCalledWith({
        industry: '蔬菜',
        bounds: [120.1, 31.2, 120.9, 31.8],
      }),
    )
  })
})
