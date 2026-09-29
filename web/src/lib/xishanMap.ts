import echarts from '../lib/echarts'
import { loadMapJson, type GeoJson } from '../lib/mapJson'

/**
 * 锡山地图注册:需要 geo 地图的页面(贴图标定/产业大屏/设备大屏)共用的
 * "加载 GeoJSON + 注册 ECharts 地图"公共步,各自追加 geo/series 差异配置。
 * 同名地图重复注册按最后一次生效,无副作用。
 */
export async function registerXishanMap(): Promise<GeoJson> {
  const geoJson = await loadMapJson()
  // GeoJSON 为运行时校验过的外部数据,仅按 ECharts 需要的注册签名收窄类型
  echarts.registerMap('xishan', geoJson as unknown as Parameters<typeof echarts.registerMap>[1])
  return geoJson
}
