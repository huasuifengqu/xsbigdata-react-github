import { useEffect, useRef, useState } from 'react'
import { bd09ToGcj02, loadTMap, waitMapReady, type TMapMapInstance } from '../lib/tmap'

export type { TMapMapInstance }

/**
 * 腾讯地图生命周期(React 版 useTMap):实例存 ref(勿入 state 触发渲染),
 * 卸载时销毁地图(防 WebGL 上下文泄漏),统一 window resize → map.resize()。
 * center 接受 BD-09 坐标(内部转 GCJ-02);center/zoom 仅取初值。
 * 审查修复 M-R2:containerRef 改 callback ref(useChart 同款生命周期契约)——
 * 容器挂载即 init、卸载 destroy,容器允许条件渲染(数据就绪才挂 div 的场景不再空白);
 * 对外返回形状(containerRef/mapRef/error/ready)不变,消费方无感。
 */
export function useTMap(centerBd09: [number, number], zoom = 14) {
  // callback ref:容器 div 挂载时落 state,effect 以 el 为依赖(挂载即 init、更换即重建)
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const mapRef = useRef<TMapMapInstance | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  // 初值经 ref 读取:center/zoom 语义为"仅初始化",无需进入依赖触发重建
  const initial = useRef({ centerBd09, zoom })

  useEffect(() => {
    if (!el) return
    let disposed = false
    // resize 监听句柄提出来,cleanup 才能移除(否则卸载后仍对已销毁实例调 resize)
    let onResize: (() => void) | null = null
    void (async () => {
      try {
        const TMap = await loadTMap()
        if (disposed) return
        const [lng, lat] = bd09ToGcj02(initial.current.centerBd09[0], initial.current.centerBd09[1])
        const map = new TMap.Map(el, {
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
  }, [el])

  return { containerRef: setEl, mapRef, error, ready }
}
