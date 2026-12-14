import type { FarmlandImgSize } from './farmland'

interface Point {
  lng: number
  lat: number
}
interface Pixel {
  x: number
  y: number
}
interface GroundImage {
  setImageURL: (src: string) => void
}
interface TileLayer {
  getTilesUrl: () => string
}
export interface FarmMap {
  centerAndZoom: (center: Point, zoom: number) => void
  pointToPixel: (point: Point) => Pixel
  disableDragging: () => void
  disableDoubleClickZoom: () => void
  disableAutoResize: () => void
  clearOverlays: () => void
  addOverlay: (layer: GroundImage) => void
}
export interface BaiduApi {
  Point: new (lng: number, lat: number) => Point
  Pixel: new (x: number, y: number) => Pixel
  MercatorProjection: new () => {
    lngLatToPoint: (point: Point) => Pixel
    pointToLngLat: (point: Pixel) => Point
  }
  TileLayer: new () => TileLayer
  MapType: new (
    name: string,
    tiles: TileLayer,
    options: { minZoom: number; maxZoom: number },
  ) => unknown
  Map: new (host: HTMLElement, options: { mapType: unknown; enableMapClick: boolean }) => FarmMap
  Bounds: new (sw: Point, ne: Point) => unknown
  GroundOverlay: new (bounds: unknown, opts: { opacity: number }) => GroundImage
}

declare global {
  interface Window {
    BMap?: BaiduApi
    xsFarmMapReady?: () => void
  }
}

let pending: Promise<BaiduApi> | undefined

/** 只在启用百度的产业详情页加载，SPA 路由切换复用同一个 SDK。 */
export function loadBaidu(ak: string): Promise<BaiduApi> {
  if (pending) return pending
  pending = new Promise<BaiduApi>((resolve, reject) => {
    const script = document.createElement('script')
    const timer = window.setTimeout(fail, 10000)
    function cleanup() {
      window.clearTimeout(timer)
      delete window.xsFarmMapReady
      script.remove()
    }
    function fail() {
      cleanup()
      reject(new Error('百度地图加载失败'))
    }
    window.xsFarmMapReady = () => {
      if (!window.BMap?.Map || !window.BMap.GroundOverlay) return fail()
      cleanup()
      resolve(window.BMap)
    }
    script.onerror = fail
    script.async = true
    script.src =
      'https://api.map.baidu.com/api?' +
      new URLSearchParams({
        v: '3.0',
        ak,
        callback: 'xsFarmMapReady',
        s: '1',
      })
    document.head.append(script)
  }).catch((error) => {
    pending = undefined
    throw error
  })
  return pending
}

export type FarmBounds = [number, number, number, number]

/** 成对阀门和部分传感器相距很近。只分离图标，保留地块上的原始定位点。 */
export function separatePins(pins: readonly Pixel[], spacing: number): Pixel[] {
  const placed = pins.map(({ x, y }) => ({ x, y }))
  for (let pass = 0; pass < 10; pass++) {
    let moved = false
    for (let i = 0; i < placed.length; i++) {
      const a = placed[i]!
      for (let j = i + 1; j < placed.length; j++) {
        const b = placed[j]!
        const dx = b.x - a.x,
          dy = b.y - a.y
        const distance = Math.hypot(dx, dy)
        if (distance >= spacing - 0.01) continue
        const half = (spacing - distance) / 2
        const x = distance ? (half * dx) / distance : half
        const y = distance ? (half * dy) / distance : 0
        a.x -= x
        a.y -= y
        b.x += x
        b.y += y
        moved = true
      }
    }
    if (!moved) break
  }
  return placed
}

/** 旧版按设备类型单独偏移图标，小定位点仍在原始坐标上。 */
export function iconDelta(
  industry: string,
  category: 'sensor' | 'camera' | 'control',
  zoom: number,
): [number, number] {
  if (category === 'control') return [0.0002, 0.0005]
  if (industry === '粮油') return [0.0003, 0.001]
  // 老蔬菜/茶果共用 15 级的智慧恬园。新茶果若使用 16 级古来承山堂，应沿用该园区偏移。
  if ((industry === '蔬菜' || industry === '茶果') && zoom === 15) return [0.0002, 0.0021]
  return [0.0001, 0.001]
}

/** 固定原版投影比例。图片北边对齐，按经度跨度确定宽度，不能用 bounds 的纬度跨度拉伸。 */
export function farmViewport(api: BaiduApi, bounds: FarmBounds, size: FarmlandImgSize) {
  const [west, south, east, north] = bounds
  if (west >= east || south >= north || !bounds.every(Number.isFinite))
    throw new Error('园区坐标无效')
  const projection = new api.MercatorProjection()
  const nw = projection.lngLatToPoint(new api.Point(west, north))
  const ne = projection.lngLatToPoint(new api.Point(east, north))
  const span = ne.x - nw.x
  const view = dimensions(span, size)
  const center = projection.pointToLngLat(
    new api.Pixel((nw.x + ne.x) / 2, nw.y - (span * size.h) / size.w / 2),
  )
  return { ...view, center }
}

function dimensions(span: number, size: FarmlandImgSize) {
  const zoom = Math.min(19, Math.max(3, Math.round(18 + Math.log2(920 / span))))
  const imageWidth = span / 2 ** (18 - zoom)
  const ratio = size.h / size.w
  if (!(imageWidth > 0 && imageWidth < 2400 && ratio > 0 && ratio < 4))
    throw new Error('园区贴图范围无效')
  const imageHeight = imageWidth * ratio
  return {
    zoom,
    imageWidth,
    imageHeight,
    width: Math.ceil(imageWidth + 112),
    height: Math.ceil(imageHeight + 196),
  }
}

/** 自有园区图使用椭球墨卡托投影。以图的西北角为原点，底图和标记共用同一比例。 */
export function localFarmViewport(bounds: FarmBounds, size: FarmlandImgSize) {
  const [west, south, east, north] = bounds
  if (
    !bounds.every(Number.isFinite) ||
    west >= east ||
    south >= north ||
    north >= 90 ||
    south <= -90
  )
    throw new Error('园区坐标无效')
  const rad = Math.PI / 180
  const eccentricity = Math.sqrt(0.00669437999014)
  const northing = (lat: number) => {
    const sin = Math.sin(Math.max(-89.9999, Math.min(89.9999, lat)) * rad)
    return Math.atanh(sin) - eccentricity * Math.atanh(eccentricity * sin)
  }
  const span = (east - west) * rad
  const view = dimensions(span * 6378137, size)
  // 蔬菜图的透明边距已足够，保留原版满幅布局。
  if (view.zoom === 15) view.width = Math.ceil(view.imageWidth + 4)
  const scale = view.imageWidth / span
  const top = northing(north)
  const left = (view.width - view.imageWidth) / 2
  const y0 = (view.height - view.imageHeight) / 2
  return {
    view,
    pixel: (lng: number, lat: number) => ({
      x: left + (lng - west) * rad * scale,
      y: y0 + (top - northing(lat)) * scale,
    }),
  }
}

// 旧大屏隐藏道路与地名，只显示园区。纯色瓦片无需加载额外路网或第三方图层。
const farmTile =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#003132"/></svg>',
  )

export function createFarmMap(
  host: HTMLElement,
  api: BaiduApi,
  bounds: FarmBounds,
  image: string,
  view: ReturnType<typeof farmViewport>,
) {
  const tiles = new api.TileLayer()
  tiles.getTilesUrl = () => farmTile
  const mapType = new api.MapType('园区', tiles, { minZoom: 3, maxZoom: 19 })
  const map = new api.Map(host, { mapType, enableMapClick: false })
  map.disableAutoResize()
  map.disableDragging()
  map.disableDoubleClickZoom()
  map.centerAndZoom(view.center, view.zoom)
  const [west, south, east, north] = bounds
  const overlay = new api.GroundOverlay(
    new api.Bounds(new api.Point(west, south), new api.Point(east, north)),
    { opacity: 1 },
  )
  overlay.setImageURL(image)
  map.addOverlay(overlay)
  // 缩放时相邻瓦片的亚像素缝隙应与园区背景同色。
  host.style.setProperty('background-color', '#003132', 'important')
  return map
}
