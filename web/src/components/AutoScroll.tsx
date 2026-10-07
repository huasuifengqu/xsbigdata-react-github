import { useEffect, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'

/** 足屏判定容差(px):吸收亚像素取整/边框误差,防贴屏内容在启停间抖动。 */
const FIT_TOLERANCE_PX = 1

/**
 * 无缝向上滚动容器:
 * 内容渲染两份,rAF 匀速上滚(默认 22px/s),滚过第一份高度即回绕实现无缝循环;
 * hover 暂停;内容不足一屏时不滚动。
 * 审查修复 L-p2:rAF 不再永续空转——不足一屏即停循环(不每帧读 scrollHeight),
 * 由 ResizeObserver 监听内容/视口高度变化重判重启;足一屏的滚动视觉行为不变。
 */
export function AutoScroll({
  children,
  speed = 22,
  style,
}: {
  children: ReactNode
  speed?: number
  style?: CSSProperties
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const paused = useRef(false)
  const offset = useRef(0)

  useEffect(() => {
    const vp = viewportRef.current
    const ct = contentRef.current
    if (!vp || !ct) return

    let raf = 0
    let running = false
    let last = performance.now()

    const tick = (now: number) => {
      // hover 暂停不进不退,但持续刷新 last——恢复时不吃一整段停摆时长的位移
      if (!paused.current) {
        const half = ct.scrollHeight / 2
        offset.current += speed * ((now - last) / 1000)
        if (offset.current >= half) offset.current -= half
        vp.scrollTop = offset.current
      }
      last = now
      raf = requestAnimationFrame(tick)
    }

    const start = () => {
      if (running) return
      running = true
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }
    const stop = () => {
      if (!running) return
      running = false
      cancelAnimationFrame(raf)
    }
    // 足屏判定:半份内容(即单份拷贝)高过视口才滚动,不足一屏停循环
    const reevaluate = () => {
      if (ct.scrollHeight / 2 > vp.clientHeight + FIT_TOLERANCE_PX) start()
      else stop()
    }

    // 内容/视口高度变化即重判:变足屏则重启滚动,变不足一屏即停
    const observer = new ResizeObserver(reevaluate)
    observer.observe(ct)
    observer.observe(vp)
    reevaluate()

    return () => {
      observer.disconnect()
      stop()
    }
  }, [speed])

  return (
    <div
      ref={viewportRef}
      onMouseEnter={() => (paused.current = true)}
      onMouseLeave={() => (paused.current = false)}
      style={{ overflow: 'hidden', ...style }}
    >
      <div ref={contentRef}>
        {/* 双份内容各自包一层并给稳定 key:避免 children 内部元素跨两份重复 key/重复 id */}
        <div key="copy-a">{children}</div>
        <div key="copy-b">{children}</div>
      </div>
    </div>
  )
}
