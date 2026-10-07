/**
 * 腾讯地图 GL JS 加载器:
 * - Key 来自 GET /api/settings/map(需 screen:view 或 systemSetting:manage 权限,安全审查 L-17 收敛),provider 缺省 'tencent';
 * - SDK 经动态 <script async> 注入,注入前校验 https + map.qq.com 白名单(防 settings 污染注入任意脚本);
 * - window 单例共享加载 Promise(失败清缓存允许重试);
 * - bd09ToGcj02:台账坐标沿老库为 BD-09,腾讯按 GCJ-02 解释,不转约偏 500 米;
 * - waitMapReady:等 tilesloaded/idle 再建覆盖物(GLJS 冷启动即建会整批丢点)。
 */

import { adminApi } from '../api/admin'

/** 最小类型面(仅声明用到的能力,未知透传)。 */
export interface TMapMapInstance {
  destroy: () => void
  resize: () => void
  on: (event: string, handler: (evt: unknown) => void) => void
  off: (event: string, handler?: (evt: unknown) => void) => void
}

type TMapNamespace = {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => TMapMapInstance
  LatLng: new (lat: number, lng: number) => unknown
  MultiMarker: new (opts: Record<string, unknown>) => {
    on: (event: string, handler: (evt: unknown) => void) => void
    updateGeometries: (list: unknown[]) => void
    destroy?: () => void
    setMap?: (m: unknown) => void
  }
  MultiLabel: new (opts: Record<string, unknown>) => {
    destroy?: () => void
    setMap?: (m: unknown) => void
  }
  MarkerStyle: new (opts: Record<string, unknown>) => Record<string, unknown>
  LabelStyle: new (opts: Record<string, unknown>) => Record<string, unknown>
}

declare global {
  interface Window {
    TMap?: TMapNamespace
    __tmapPromise?: Promise<TMapNamespace> | undefined
  }
}

/** 拉取地图配置并注入 SDK;未配置 Key 抛中文错误。 */
export function loadTMap(signal?: AbortSignal): Promise<TMapNamespace> {
  if (window.TMap) return Promise.resolve(window.TMap)
  window.__tmapPromise ??= (async () => {
    const settings = await adminApi.settings.map.get(signal)
    const key = settings?.keyTencent
    if (!key) throw new Error('未配置腾讯地图 Key,请到系统设置维护')
    const src = `https://map.qq.com/api/gljs?v=1.exp&key=${encodeURIComponent(key)}`
    // 安全校验:仅允许腾讯官方域名,防配置注入任意脚本
    const parsed = new URL(src)
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'map.qq.com') {
      throw new Error('地图服务配置不合法')
    }
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = src
      script.async = true
      script.onload = () => resolve()
      script.onerror = () => reject(new Error('腾讯地图加载失败'))
      document.head.appendChild(script)
    })
    if (!window.TMap) throw new Error('腾讯地图加载失败')
    return window.TMap
  })()
  return window.__tmapPromise.catch((e) => {
    window.__tmapPromise = undefined
    throw e
  })
}

/** 等地图瓦片就绪(超时兜底),防止冷启动建覆盖物整批丢失;先到先收尾,监听与定时器一并清理。 */
export function waitMapReady(map: TMapMapInstance, timeoutMs = 2000): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      map.off('tilesloaded', finish)
      map.off('idle', finish)
      window.clearTimeout(timer)
      resolve()
    }
    const timer = window.setTimeout(finish, timeoutMs)
    map.on('tilesloaded', finish)
    map.on('idle', finish)
  })
}

/** BD-09 → GCJ-02(百度官方逆变换)。 */
export function bd09ToGcj02(lng: number, lat: number): [number, number] {
  const x = lng - 0.0065
  const y = lat - 0.006
  const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin((y * Math.PI * 3000) / 180)
  const theta = Math.atan2(y, x) - 0.000003 * Math.cos((x * Math.PI * 3000) / 180)
  return [z * Math.cos(theta), z * Math.sin(theta)]
}
