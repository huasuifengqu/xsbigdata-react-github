import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

import './AutoScroll.css'

/** 足屏判定容差(px):吸收亚像素取整/边框误差,防贴屏内容在启停间抖动。 */
const FIT_TOLERANCE_PX = 1

/**
 * 无缝向上滚动容器:
 * 内容渲染两份,滚动全程交给 CSS 动画——内容包裹层 translateY(-50%) 无限循环;
 * 动画时长由 ResizeObserver 按单份高度/速度(speed px/s)换算写入 --marquee-duration;
 * hover/键盘焦点即暂停(:hover/:focus-within 暂停动画),系统开启"减少动态效果"时不滚动;
 * 内容不足一屏时不挂动画类(L-p2 语义保留:不空转),内容/视口尺寸变化时重判启停。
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
  const [rolling, setRolling] = useState(false)

  useEffect(() => {
    const vp = viewportRef.current
    const ct = contentRef.current
    if (!vp || !ct) return

    // 足屏判定:半份内容(即单份拷贝)高过视口才滚动,不足一屏不挂动画;
    // 足屏时把"单份高度 / 速度"换算成动画时长(滚过一份的秒数)写入 CSS 变量
    const reevaluate = () => {
      const half = ct.scrollHeight / 2
      const fits = half > vp.clientHeight + FIT_TOLERANCE_PX && speed > 0
      if (fits) ct.style.setProperty('--marquee-duration', `${half / speed}s`)
      setRolling(fits)
    }

    // 内容/视口高度变化即重判:变足屏则挂动画,变不足一屏即摘
    const observer = new ResizeObserver(reevaluate)
    observer.observe(ct)
    observer.observe(vp)
    reevaluate()

    return () => observer.disconnect()
  }, [speed])

  return (
    <div ref={viewportRef} style={{ overflow: 'hidden', ...style }}>
      <div
        ref={contentRef}
        className={
          rolling ? 'auto-scroll-content auto-scroll-content--rolling' : 'auto-scroll-content'
        }
      >
        {/* 双份内容各自包一层并给稳定 key:避免 children 内部元素跨两份重复 key/重复 id */}
        <div key="copy-a">{children}</div>
        <div key="copy-b">{children}</div>
      </div>
    </div>
  )
}
