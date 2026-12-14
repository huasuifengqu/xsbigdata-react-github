import { describe, expect, it, vi } from 'vitest'
import {
  localFarmViewport,
  farmViewport,
  iconDelta,
  loadBaidu,
  separatePins,
  type BaiduApi,
} from './baiduFarmland'

describe('百度园区地图', () => {
  it('分开成对阀门，孤立图标和原始坐标不动', () => {
    const source = [
      { x: 300, y: 182 },
      { x: 291, y: 172 },
      { x: 145, y: 76 },
    ]
    const [a, b, c] = separatePins(source, 36)
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeCloseTo(36)
    expect(source[0]).toEqual({ x: 300, y: 182 })
    expect(c).toEqual(source[2])
  })
  it('相邻传感器图标让出点击区域，保留两者中点', () => {
    const [a, b] = separatePins(
      [
        { x: 36, y: 27 },
        { x: 0, y: 0 },
      ],
      64,
    )
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeCloseTo(64)
    expect(a!.x + b!.x).toBeCloseTo(36)
    expect(a!.y + b!.y).toBeCloseTo(27)
  })
  it('粮油节点、监控和灌溉分别使用原版图标偏移', () => {
    expect(iconDelta('粮油', 'sensor', 16)).toEqual([0.0003, 0.001])
    expect(iconDelta('粮油', 'camera', 16)).toEqual([0.0003, 0.001])
    expect(iconDelta('粮油', 'control', 16)).toEqual([0.0002, 0.0005])
    expect(iconDelta('蔬菜', 'camera', 15)).toEqual([0.0002, 0.0021])
    expect(iconDelta('茶果', 'sensor', 16)).toEqual([0.0001, 0.001])
    expect(iconDelta('水产', 'sensor', 16)).toEqual([0.0001, 0.001])
  })
  it('按经度跨度选择缩放等级，图片北边对齐，南边界不拉伸图片', () => {
    class Point {
      lng: number
      lat: number
      constructor(lng: number, lat: number) {
        this.lng = lng
        this.lat = lat
      }
    }
    class Pixel {
      x: number
      y: number
      constructor(x: number, y: number) {
        this.x = x
        this.y = y
      }
    }
    class MercatorProjection {
      lngLatToPoint(p: Point) {
        return new Pixel(p.lng * 111320, p.lat * 130000)
      }
      pointToLngLat(p: Pixel) {
        return new Point(p.x / 111320, p.y / 130000)
      }
    }
    const api = { Point, Pixel, MercatorProjection } as unknown as BaiduApi
    const rice = farmViewport(api, [120.467737, 31.62949, 120.501082, 31.667914], {
      w: 1145,
      h: 561,
    })
    expect(rice.zoom).toBe(16)
    expect(rice.center.lat).toBeCloseTo(31.661, 3)
    expect(rice.center.lng).toBeCloseTo(120.48441, 5)
    expect(
      farmViewport(api, [120.450737, 31.62649, 120.515082, 31.665914], { w: 1500, h: 938 }).zoom,
    ).toBe(15)
    expect(() => farmViewport(api, [1, 2, 1, 4], { w: 1, h: 1 })).toThrow()
  })
  it('同页并发只加载一次，失败可重试且参数无法改变脚本来源', async () => {
    vi.useFakeTimers()
    try {
      const first = loadBaidu('test&callback=other')
      expect(first).toBe(loadBaidu('test&callback=other'))
      const script = document.querySelector<HTMLScriptElement>(
        'script[src^="https://api.map.baidu.com/"]',
      )!
      expect(new URL(script.src).searchParams.get('callback')).toBe('xsFarmMapReady')
      script.dispatchEvent(new Event('error'))
      await expect(first).rejects.toThrow('百度地图加载失败')
      expect(document.contains(script)).toBe(false)
      const second = loadBaidu('retry')
      expect(second).not.toBe(first)
      vi.advanceTimersByTime(10000)
      await expect(second).rejects.toThrow('百度地图加载失败')
      expect(window.xsFarmMapReady).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })
})

it('本地投影在原图复现粮油节点 128，不依赖百度脚本', () => {
  const { view, pixel } = localFarmViewport([120.467737, 31.62949, 120.501082, 31.667914], {
    w: 1145,
    h: 561,
  })
  const origin = pixel(120.467737, 31.667914),
    node = pixel(120.48316595041956, 31.66531639702945)
  expect(view.zoom).toBe(16)
  expect(((node.x - origin.x) * 1145) / view.imageWidth).toBeCloseTo(529.8, 1)
  expect(((node.y - origin.y) * 1145) / view.imageWidth).toBeCloseTo(104.28, 1)
  expect(() => localFarmViewport([1, 2, 1, 3], { w: 100, h: 60 })).toThrow()
})
