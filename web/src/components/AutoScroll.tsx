import { useEffect, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'

/**
 * 无缝向上滚动容器:
 * 内容渲染两份,rAF 匀速上滚(默认 22px/s),滚过第一份高度即回绕实现无缝循环;
 * hover 暂停;内容不足一屏时不滚动。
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
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const vp = viewportRef.current
      const ct = contentRef.current
      if (vp && ct && !paused.current) {
        const half = ct.scrollHeight / 2
        if (half > vp.clientHeight) {
          offset.current += speed * ((now - last) / 1000)
          if (offset.current >= half) offset.current -= half
          vp.scrollTop = offset.current
        }
      }
      last = now
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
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
