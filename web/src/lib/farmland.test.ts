import { describe, expect, it } from 'vitest'
import {
  applyCalibratePreview,
  boundsFromCorners,
  calibrateAnchorSeries,
  calibrateBaseOption,
  calibrateImageGraphic,
  camerasFromPoints,
  farmlandImageLatSpan,
  farmlandImageUrl,
  farmlandOverlayRect,
  farmlandViewCenter,
  fitFarmlandViewOption,
  geoJsonToBlockLines,
  isCoordPair,
  pointIconOffsets,
} from './farmland'

describe('isCoordPair', () => {
  it('拒绝非法坐标', () => {
    expect(isCoordPair(null)).toBe(false)
    expect(isCoordPair([1])).toBe(false)
    expect(isCoordPair([Number.NaN, 2])).toBe(false)
    expect(isCoordPair([1.2, 3.4])).toBe(true)
  })
})

describe('geoJsonToBlockLines', () => {
  it('摊平 Polygon 全部环为 lines 坐标序列', () => {
    const geo = {
      type: 'FeatureCollection',
      features: [
        {
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [120.5, 31.6],
                [120.51, 31.6],
                [120.51, 31.61],
                [120.5, 31.6],
              ],
            ],
          },
        },
      ],
    }
    const lines = geoJsonToBlockLines(geo)
    expect(lines).toHaveLength(1)
    expect(lines[0]?.coords).toHaveLength(4)
  })
  it('非法输入返回空数组', () => {
    expect(geoJsonToBlockLines(null)).toEqual([])
    expect(geoJsonToBlockLines({ type: 'Nope' })).toEqual([])
  })
})

describe('farmlandOverlayRect', () => {
  const img = { w: 1000, h: 500 }
  it('西/北缘对齐,高按纵横比(不拉伸)', () => {
    const rect = farmlandOverlayRect([10, 100], [110, 60], img)
    expect(rect).toEqual({ left: 10, top: 60, width: 100, height: 50 })
  })
  it('零宽/非法投影返回 null', () => {
    expect(farmlandOverlayRect([10, 100], [10, 60], img)).toBeNull()
    expect(farmlandOverlayRect([Number.NaN, 0], [1, 1], img)).toBeNull()
  })
})

describe('farmlandViewCenter / farmlandImageLatSpan', () => {
  it('视野中心 = 贴图自身中心(北缘对齐后向南半个图高)', () => {
    const bounds: [number, number, number, number] = [120, 30, 121, 31]
    const img = { w: 1000, h: 500 }
    const latSpan = farmlandImageLatSpan(bounds, img)
    const center = farmlandViewCenter(bounds, img)
    expect(center[0]).toBeCloseTo(120.5)
    expect(center[1]).toBeCloseTo(31 - latSpan / 2)
  })
})

describe('fitFarmlandViewOption', () => {
  const chart = {
    setOption: () => undefined,
    // 基准 zoom=1 下,x 按 100px/度、y 反向(北在上),保证宽高均非零
    convertToPixel: (_f: unknown, v: [number, number]) =>
      [(v[0] - 120) * 100, (31 - v[1]) * 100] as [number, number],
  }
  it('目标 zoom = 容器宽 × ratio ÷ 基准像素宽', () => {
    const bounds: [number, number, number, number] = [120, 30, 121, 31]
    const fit = fitFarmlandViewOption(chart, bounds, 800, 0.8, null)
    expect(fit?.zoom).toBeCloseTo(6.4)
    expect(fit?.center.length).toBe(2)
  })
  it('容器宽 0 → null(前置不满足)', () => {
    const bounds: [number, number, number, number] = [120, 30, 121, 31]
    expect(fitFarmlandViewOption(chart, bounds, 0, 0.8, null)).toBeNull()
  })
})

describe('pointIconOffsets', () => {
  it('仅重合点对做对称横让,其余保持纵向锚点', () => {
    const nodes = [
      { lng: 120, lat: 31 },
      { lng: 121, lat: 31 },
    ]
    const cameras = [{ lng: 120, lat: 31 }]
    const { nodeOffsets, cameraOffsets } = pointIconOffsets(nodes, cameras, 55, -48.5)
    expect(nodeOffsets[0]).toEqual([55, -48.5])
    expect(nodeOffsets[1]).toEqual([0, -48.5])
    expect(cameraOffsets[0]).toEqual([-55, -48.5])
  })
})

// ---- 标定页纯函数(原 FarmlandCalibratePage 内联逻辑下沉,行为钉住) ----

describe('boundsFromCorners', () => {
  it('四角完整返回 bounds 元组', () => {
    expect(boundsFromCorners({ swLng: 120.1, swLat: 31.2, neLng: 120.9, neLat: 31.8 })).toEqual([
      120.1, 31.2, 120.9, 31.8,
    ])
  })
  it('任一角缺失(null)或非有限数返回 null', () => {
    expect(boundsFromCorners({ swLng: null, swLat: 31.2, neLng: 120.9, neLat: 31.8 })).toBeNull()
    expect(
      boundsFromCorners({ swLng: Number.NaN, swLat: 31.2, neLng: 120.9, neLat: 31.8 }),
    ).toBeNull()
  })
})

describe('farmlandImageUrl / camerasFromPoints', () => {
  it('底图 URL 按约定端点并对产业名编码', () => {
    expect(farmlandImageUrl('蔬菜')).toBe(
      `/api/industry-screen/farmland-image/${encodeURIComponent('蔬菜')}`,
    )
  })
  it('只取 camera 类别并裁剪为名称/经纬度', () => {
    const cameras = camerasFromPoints([
      { name: '塘口北相机', lng: 120.3, lat: 31.4, category: 'camera' },
      { name: '一号塘节点', lng: 120.2, lat: 31.3, category: 'node' },
      { name: '无类别', lng: 120.4, lat: 31.5 },
    ])
    expect(cameras).toEqual([{ name: '塘口北相机', lng: 120.3, lat: 31.4 }])
  })
})

describe('calibrateBaseOption / calibrateImageGraphic / calibrateAnchorSeries', () => {
  it('geo 基座:xishan 地图禁漫游 + 空 series', () => {
    const option = calibrateBaseOption()
    expect(option.geo?.map).toBe('xishan')
    expect(option.geo?.roam).toBe(false)
    expect(option.series).toEqual([])
  })
  it('graphic 元素继承矩形几何并固定 id/z', () => {
    const rect = { left: 10, top: 60, width: 100, height: 50 }
    const g = calibrateImageGraphic(rect, '/img/farmland.png')
    expect(g).toEqual({
      id: 'calibrate-image',
      type: 'image',
      left: 10,
      top: 60,
      z: 2,
      silent: true,
      style: { image: '/img/farmland.png', width: 100, height: 50 },
    })
  })
  it('锚点双 series:节点青点 + 摄像机三角,重合点位对称横让', () => {
    const series = calibrateAnchorSeries(
      [
        { name: '同杆节点', lng: 120, lat: 31 },
        { name: '独立节点', lng: 121, lat: 31 },
      ],
      [{ name: '同杆相机', lng: 120, lat: 31 }],
    )
    expect(series).toHaveLength(2)
    expect(series[0]?.type).toBe('scatter')
    expect(series[1]?.symbol).toBe('triangle')
    const nodeData = series[0]?.data as {
      name: string
      value: [number, number]
      symbolOffset: [number, number]
    }[]
    expect(nodeData[0]).toEqual({ name: '同杆节点', value: [120, 31], symbolOffset: [12, 0] })
    expect(nodeData[1]?.symbolOffset).toEqual([0, 0])
    const cameraData = series[1]?.data as { symbolOffset: [number, number] }[]
    expect(cameraData[0]?.symbolOffset).toEqual([-12, 0])
  })
})

describe('applyCalibratePreview', () => {
  // 基准 zoom=1 下 x 按 100px/度、y 反向(北在上),保证宽高非零、投影可用
  function makeChart() {
    const calls: Record<string, unknown>[] = []
    return {
      calls,
      chart: {
        setOption: (o: Record<string, unknown>) => {
          calls.push(o)
          return undefined
        },
        convertToPixel: (_f: unknown, v: [number, number]) =>
          [(v[0] - 120) * 100, (31 - v[1]) * 100] as [number, number],
      },
    }
  }
  const bounds: [number, number, number, number] = [120, 30, 121, 31]
  const input = {
    bounds,
    imageUrl: '/img/farmland.png',
    imgSize: null,
    nodes: [{ name: '节点', lng: 120.2, lat: 30.5 }],
    cameras: [{ name: '相机', lng: 120.3, lat: 30.4 }],
    containerWidth: 800,
    fitWidthRatio: 0.8,
  }

  it('三步按序执行:基准测量 → geo 视野 → graphic 贴图 → 锚点 series', () => {
    const { chart, calls } = makeChart()
    applyCalibratePreview(chart, input)
    // 第 1 次是 fitFarmlandViewOption 两趟标定的基准 setOption({geo:{zoom:1}})
    expect(calls).toHaveLength(4)
    // 2) 视野:zoom = 800×0.8÷100 = 6.4,center 为贴图自身中心
    const geo = calls[1]?.geo as { zoom: number; center: [number, number] }
    expect(geo.zoom).toBeCloseTo(6.4)
    expect(geo.center).toHaveLength(2)
    // 3) 贴图:bounds 投影宽 100px,保比例矩形进 graphic
    const graphic = calls[2]?.graphic as {
      id: string
      style: { image: string; width: number; height: number }
    }[]
    expect(graphic).toHaveLength(1)
    expect(graphic[0]?.id).toBe('calibrate-image')
    expect(graphic[0]?.style.width).toBe(100)
    expect(graphic[0]?.style.height).toBeGreaterThan(0)
    // 4) 锚点:节点/摄像机双 series,数量与输入一致
    const series = calls[3]?.series as { type: string; data: unknown[] }[]
    expect(series).toHaveLength(2)
    expect(series[0]?.data).toHaveLength(1)
    expect(series[1]?.data).toHaveLength(1)
  })

  it('视野标定前置不满足(容器宽 0)→ 不发任何 setOption', () => {
    const { chart, calls } = makeChart()
    applyCalibratePreview(chart, { ...input, containerWidth: 0 })
    expect(calls).toHaveLength(0)
  })

  it('无底图产业跳过贴图步骤,锚点 series 照常渲染', () => {
    const { chart, calls } = makeChart()
    applyCalibratePreview(chart, { ...input, imageUrl: null })
    expect(calls).toHaveLength(3)
    expect(calls[0]?.geo).toBeDefined() // 基准测量
    expect(calls[1]?.geo).toBeDefined() // 视野
    expect(calls[2]?.series).toBeDefined() // 锚点
  })
})
