/**
 * 老版锡山地图 GeoJSON(9 镇街道 + 8 园区)加载器,大屏与贴图标定页共用。
 * 数据在 public/map 走原生 fetch(474KB JSON 编成 JS 模块的解析开销远大于 fetch+JSON.parse);
 * 模块级单例缓存 Promise,全应用只加载一次。
 */

/** GeoJSON 要素(ECharts geo 仅用到 properties.name)。 */
export interface GeoFeature {
  properties: { name: string }
}

/** GeoJSON 顶层结构(仅声明本系统用到的字段)。 */
export interface GeoJson {
  type: 'FeatureCollection'
  features: GeoFeature[]
}

let mapJsonPromise: Promise<GeoJson> | null = null

/** GeoJSON 顶层守卫(ECharts geo 仅消费 features[].properties.name)。 */
function isGeoJson(raw: unknown): raw is GeoJson {
  return (
    !!raw &&
    typeof raw === 'object' &&
    Array.isArray((raw as GeoJson).features) &&
    (raw as GeoJson).features.length > 0 &&
    (raw as GeoJson).features.every(
      (f) => !!f && typeof f === 'object' && typeof f.properties?.name === 'string',
    )
  )
}

/** 加载并校验地图数据;内容为空或格式异常时抛错,由调用方决定提示策略。 */
export function loadMapJson(): Promise<GeoJson> {
  mapJsonPromise ??= fetch(`${import.meta.env.BASE_URL}map/map.json`)
    .then((res) => {
      if (!res.ok) {
        throw new Error(`地图数据(map.json)加载失败:HTTP ${res.status}`)
      }
      return res.json() as Promise<unknown>
    })
    .then((res) => {
      if (!isGeoJson(res)) {
        throw new Error('地图数据(map.json)为空或格式异常')
      }
      return res
    })
    // 失败即复位缓存(对齐 tmap.ts 的加载语义),网络恢复后可重试而非永久 reject
    .catch((e: unknown) => {
      mapJsonPromise = null
      throw e
    })
  return mapJsonPromise
}
