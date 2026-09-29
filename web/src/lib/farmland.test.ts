import { describe, expect, it } from 'vitest'
import {
  farmlandImageLatSpan,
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
