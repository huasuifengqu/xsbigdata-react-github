import echarts from '../lib/echarts'
import { loadMapJson, type GeoJson } from '../lib/mapJson'

/**
 * 锡山地图注册:需要 geo 地图的页面(贴图标定/产业大屏/设备大屏)共用的
 * "加载 GeoJSON + 注册 ECharts 地图"公共步,各自追加 geo/series 差异配置。
 * GeoJSON 由加载器缓存。每次调用仍会把同名地图注册到 ECharts。
 */
export async function registerXishanMap(): Promise<GeoJson> {
  const geoJson = await loadMapJson()
  // 加载器只校验要素名称等业务字段，完整几何数据随原始对象交给 ECharts。
  echarts.registerMap('xishan', geoJson as unknown as Parameters<typeof echarts.registerMap>[1])
  return geoJson
}
