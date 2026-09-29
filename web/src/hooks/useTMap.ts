import { useEffect, useRef, useState } from 'react'
import { bd09ToGcj02, loadTMap, waitMapReady, type TMapMapInstance } from '../lib/tmap'

export type { TMapMapInstance }

/**
 * 腾讯地图生命周期(React 版 useTMap):实例存 ref(勿入 state 触发渲染),
 * 卸载时销毁地图(防 WebGL 上下文泄漏),统一 window resize → map.resize()。
 * center 接受 BD-09 坐标(内部转 GCJ-02);center/zoom 仅取初值。
 */
export function useTMap(centerBd09: [number, number], zoom = 14) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<TMapMapInstance | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  // 初值经 ref 读取:center/zoom 语义为"仅初始化",无需进入依赖触发重建
  const initial = useRef({ centerBd09, zoom })

  useEffect(() => {
    let disposed = false
    // resize 监听句柄提出来,cleanup 才能移除(否则卸载后仍对已销毁实例调 resize)
    let onResize: (() => void) | null = null
    const el = containerRef.current
    if (!el) return
    void (async () => {
      try {
        const TMap = await loadTMap()
        if (disposed || !containerRef.current) return
        const [lng, lat] = bd09ToGcj02(initial.current.centerBd09[0], initial.current.centerBd09[1])
        const map = new TMap.Map(containerRef.current, {
          center: new TMap.LatLng(lat, lng),
          zoom: initial.current.zoom,
          baseMap: { type: 'satellite' },
          rotation: 0,
          pitch: 0,
        })
        await waitMapReady(map)
        if (disposed) {
          map.destroy()
          return
        }
        mapRef.current = map
        setReady(true)
        onResize = () => map.resize()
        window.addEventListener('resize', onResize)
      } catch (e) {
        if (!disposed) setError(e instanceof Error ? e.message : '地图加载失败')
      }
    })()
    return () => {
      disposed = true
      if (onResize) window.removeEventListener('resize', onResize)
      mapRef.current?.destroy()
      mapRef.current = null
    }
  }, [])

  return { containerRef, mapRef, error, ready }
}
