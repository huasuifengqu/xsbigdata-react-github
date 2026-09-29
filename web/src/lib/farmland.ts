/**
 * 产业子页农田图层(老 9927 GroundOverlay 复刻)的类型与纯函数:
 * farmland-config 响应形态、GeoJSON 田块边界 → ECharts lines 数据、边界文件拉取解析。
 * 只依赖原生 fetch,不引第三方地理库(保持 SPA 轻加载)。
 */

/** ECharts lines 系列的一条折线(田块边界环,geo 坐标)。 */
export interface BlockLine {
  coords: [number, number][]
}

/** GeoJSON 最小类型面(仅识别 Polygon/MultiPolygon 的环坐标,其余特性忽略)。 */
interface GeoJsonFeatureLike {
  geometry?: {
    type?: string
    coordinates?: unknown
  } | null
}

/** 数值坐标对守卫(防脏数据进图表)。导出供 useFarmlandMap 复用(TypeScript 审查 B6)。 */
export function isCoordPair(c: unknown): c is [number, number] {
  return Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1])
}

/** 闭合环守卫:至少 3 点且全部为合法坐标对。 */
function isRing(c: unknown): c is [number, number][] {
  return Array.isArray(c) && c.length >= 3 && c.every(isCoordPair)
}

/**
 * 田块边界 GeoJSON(FeatureCollection)摊平为 lines 系列数据:
 * Polygon 取全部环(含内环岛/坑),MultiPolygon 逐面展开;非法环跳过。
 */
export function geoJsonToBlockLines(raw: unknown): BlockLine[] {
  const fc = raw as { type?: string; features?: GeoJsonFeatureLike[] } | null
  if (!fc || fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
    return []
  }
  const lines: BlockLine[] = []
  for (const feature of fc.features) {
    const geom = feature?.geometry
    if (!geom) {
      continue
    }
    if (geom.type === 'Polygon') {
      const rings = geom.coordinates
      if (Array.isArray(rings)) {
        for (const ring of rings) {
          if (isRing(ring)) {
            lines.push({ coords: ring.map((c) => [c[0], c[1]] as [number, number]) })
          }
        }
      }
    } else if (geom.type === 'MultiPolygon') {
      const polys = geom.coordinates
      if (Array.isArray(polys)) {
        for (const poly of polys) {
          if (!Array.isArray(poly)) {
            continue
          }
          for (const ring of poly) {
            if (isRing(ring)) {
              lines.push({ coords: ring.map((c) => [c[0], c[1]] as [number, number]) })
            }
          }
        }
      }
    }
  }
  return lines
}

/**
 * 底图贴图几何(老 9927 GroundOverlay stretch=false 语义,线上 9927 页面实测校准):
 * 宽度铺满 bounds 经度跨度、北缘(上边)对齐 bounds 北缘、纵向按图片**原始纵横比**定高、不拉伸。
 *
 * 三个产业子页(Generic/Zy/Liangyou)共用此处实现:贴图一旦按 bounds 矩形拉伸,画面本身会被
 * 纵向拉长(实测茶果等产业底图 2560×1600 与 bounds 宽高比 0.74 相差 2.17 倍),而设备坐标是
 * 按老版保比例画面人工标定的,于是点位相对底图图案整体错位——表现为"贴图扭曲 + 点位偏移"。
 * 保比例是唯一与标定基准一致的画法,故几何只在此处定义一次,页面不再各写一份。
 */

/** 图片自然尺寸尚未探测到时的回退纵横比(老版粮油底图 1145×561,仅供首帧兜底)。 */
export const FALLBACK_IMG_ASPECT = 1145 / 561

/**
 * fitFarmlandView 绝对换算结果的 clamp 区间(审查 C-14)。
 * 正常工作点在几十倍(ECharts geo 基准 zoom=1 的量级);越界说明换算已失真
 * (geo 未完成布局/脏 bounds),宁可停在合理画面也不放大到荒谬比例。
 */
export const FIT_ZOOM_MIN = 0.5
export const FIT_ZOOM_MAX = 100

/** 底图原始像素尺寸。 */
export interface FarmlandImgSize {
  w: number
  h: number
}

/** 贴图像素矩形(ECharts graphic 直接消费)。 */
export interface FarmlandRect {
  left: number
  top: number
  width: number
  height: number
}

/** 图片宽高比(尺寸未知或脏数据时回退,保证首帧也有合理画面)。 */
function imageAspect(img: FarmlandImgSize | null): number {
  if (!img || !Number.isFinite(img.w) || !Number.isFinite(img.h) || img.w <= 0 || img.h <= 0) {
    return FALLBACK_IMG_ASPECT
  }
  return img.w / img.h
}

/**
 * 贴图的纬度跨度:贴图宽度铺满 bounds 经度跨度,高度按图片纵横比反推
 * (经度跨度先按中心纬度余弦折算为等效纬度长度,保证与 geo 的 aspectScale 口径一致)。
 */
export function farmlandImageLatSpan(
  bounds: [number, number, number, number],
  img: FarmlandImgSize | null,
): number {
  const [swLng, swLat, neLng, neLat] = bounds
  const midLat = (swLat + neLat) / 2
  return (Math.abs(neLng - swLng) * Math.cos((midLat * Math.PI) / 180)) / imageAspect(img)
}

/**
 * 视野中心:取**贴图自身中心**,而非 bounds 几何中心——贴图北缘对齐 bounds 北缘,
 * 故其中心在北缘向南半个图高。底图通常远矮于 bounds(如粮油贴图仅占 bounds 高度 36%),
 * 若按 bounds 中心对准,贴图会在视野里明显偏上、中栏留白。
 */
export function farmlandViewCenter(
  bounds: [number, number, number, number],
  img: FarmlandImgSize | null,
): [number, number] {
  const [swLng, , neLng, neLat] = bounds
  return [(swLng + neLng) / 2, neLat - farmlandImageLatSpan(bounds, img) / 2]
}

/** 视野标定所需的最小图表能力(结构化最小面,解耦 ECharts 版本类型差异)。 */
export interface FarmlandFitChart {
  setOption: (option: { geo?: Record<string, unknown> }) => unknown
  convertToPixel: (finder: { geoIndex: number }, value: [number, number]) => unknown
}

/**
 * 视野标定(审查 V-22 单一实现,此前产业子页 useFarmlandMap 与管理端标定页各写一份,
 * 一旦漂移即"标定所见"与"子页所得"错位):目标 = bounds 按容器宽 × fitWidthRatio 的换算 zoom。
 * 两趟标定(审查 C-14):先回基准 zoom=1 量出 bounds 的基准像素宽(zoom 的不变量;
 * 中间态同帧合并不产生可见闪烁),再绝对换算目标 zoom,杜绝以"上次 zoom 为基数"的迭代逼近;
 * clamp 兜底换算异常。中心取贴图自身中心(farmlandViewCenter:贴图通常远矮于 bounds,
 * 按 bounds 中心对准会偏上)。
 * 返回 null = 前置不满足或换算异常,调用方保持现状早退。
 */
export function fitFarmlandViewOption(
  chart: FarmlandFitChart,
  bounds: [number, number, number, number],
  containerWidth: number,
  fitWidthRatio: number,
  img: FarmlandImgSize | null,
): { zoom: number; center: [number, number] } | null {
  if (containerWidth === 0) {
    return null
  }
  try {
    // 第一趟:基准 zoom 下量宽
    chart.setOption({ geo: { zoom: 1 } })
    const sw = chart.convertToPixel({ geoIndex: 0 }, [bounds[0], bounds[1]])
    const ne = chart.convertToPixel({ geoIndex: 0 }, [bounds[2], bounds[3]])
    if (!isCoordPair(sw) || !isCoordPair(ne)) {
      return null
    }
    const w0 = Math.abs(ne[0] - sw[0])
    const h0 = Math.abs(ne[1] - sw[1])
    if (w0 === 0 || h0 === 0) {
      return null
    }
    // 第二趟:绝对换算 + clamp(正常量级几十倍,越界即视为换算异常)
    const zoom = Math.min(
      FIT_ZOOM_MAX,
      Math.max(FIT_ZOOM_MIN, (containerWidth * fitWidthRatio) / w0),
    )
    return { zoom, center: farmlandViewCenter(bounds, img) }
  } catch {
    return null
  }
}

/**
 * 贴图像素矩形:西缘/北缘对齐 bounds 投影后的西北角,纵向按图片纵横比定高(不拉伸填满 bounds)。
 * sw/ne 为 bounds 西南/东北角经 ECharts `convertToPixel` 投影得到的像素坐标。
 * 投影不可用(geo 未完成布局)或退化为零宽时返回 null,由调用方跳过本次绘制。
 */
export function farmlandOverlayRect(
  sw: [number, number],
  ne: [number, number],
  img: FarmlandImgSize | null,
): FarmlandRect | null {
  if (![...sw, ...ne].every(Number.isFinite)) {
    return null
  }
  const width = Math.abs(ne[0] - sw[0])
  if (width === 0) {
    return null
  }
  return {
    left: Math.min(sw[0], ne[0]),
    top: Math.min(sw[1], ne[1]),
    width,
    height: width / imageAspect(img),
  }
}

/** 打点图标避让所需的最小坐标信息。 */
export interface PointLike {
  lng: number
  lat: number
}

/**
 * 节点/摄像机图标的 symbolOffset。
 *
 * 通讯节点与摄像机常同杆安装(坐标重合),图标会完全重叠、被压在下面的那个点不到,
 * 故对真正重合的点对做对称并排(各让出半个图标宽)。
 * **除此之外一律只保留纵向锚点偏移**(三角旗/枪机图标以底边对准地理点):
 * 无条件横向错位会把每一个点位整体推离真实坐标,底图上的设备看起来"整体偏了半个图标",
 * 这正是"点位偏移"的直接来源——避让只对重合点位生效,不能以牺牲全部点位的精度为代价。
 *
 * @param halfWidth 重合时横向让开的像素(半个图标宽)
 * @param anchorY   纵向锚点偏移(半个图标高,取负使图标底边落在地理点)
 */
export function pointIconOffsets(
  nodes: readonly PointLike[],
  cameras: readonly PointLike[],
  halfWidth: number,
  anchorY: number,
  eps = 1e-6,
): { nodeOffsets: [number, number][]; cameraOffsets: [number, number][] } {
  const same = (a: PointLike, b: PointLike) =>
    Math.abs(a.lng - b.lng) < eps && Math.abs(a.lat - b.lat) < eps
  return {
    nodeOffsets: nodes.map((n) =>
      cameras.some((c) => same(n, c)) ? [halfWidth, anchorY] : [0, anchorY],
    ),
    cameraOffsets: cameras.map((c) =>
      nodes.some((n) => same(n, c)) ? [-halfWidth, anchorY] : [0, anchorY],
    ),
  }
}

/**
 * 探测底图原始像素尺寸(保比例放置必需:图层按自然比例定高,不能拉伸到 bounds)。
 * 探测异步完成,失败返回 null——调用方先用回退比例渲染首帧,探测成功后再重算视野与贴图。
 */
export function probeFarmlandImageSize(url: string): Promise<FarmlandImgSize | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight })
    img.onerror = () => resolve(null)
    img.src = url
  })
}
