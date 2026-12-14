import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

import './AutoScroll.css'

/** 足屏判定容差(px):吸收亚像素取整/边框误差,防贴屏内容在启停间抖动。 */
const FIT_TOLERANCE_PX = 1

/**
 * 默认只滚动溢出的内容，悬停或聚焦时暂停。
 * 指定 playback 时由外部播放控件决定状态，按视口补足副本以便大屏连续展示。
 */
export function AutoScroll({
  children,
  speed = 22,
  playback,
  style,
}: {
  children: ReactNode | ((copy: boolean) => ReactNode)
  speed?: number
  playback?: 'running' | 'paused'
  style?: CSSProperties
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const cycleHeight = useRef(0)
  const [rolling, setRolling] = useState(false)
  const [copies, setCopies] = useState(2)
  const continuous = playback !== undefined

  useEffect(() => {
    const vp = viewportRef.current
    const ct = contentRef.current
    const first = ct?.firstElementChild
    if (!vp || !ct || !first) return

    const reevaluate = () => {
      const height = first.getBoundingClientRect().height
      cycleHeight.current = Math.round(height)
      const active =
        height > 0 && speed > 0 && (continuous || height > vp.clientHeight + FIT_TOLERANCE_PX)
      if (active && !continuous) {
        ct.style.setProperty('--marquee-duration', `${height / speed}s`)
        ct.style.setProperty('--marquee-offset', `${-height}px`)
      }
      setCopies(continuous && active ? Math.max(2, Math.ceil(vp.clientHeight / height) + 1) : 2)
      setRolling(active)
    }

    // 内容/视口高度变化即重判:变足屏则挂动画,变不足一屏即摘
    const observer = new ResizeObserver(reevaluate)
    observer.observe(first)
    observer.observe(vp)
    reevaluate()

    return () => observer.disconnect()
  }, [speed, continuous])

  // 受控的分组列表用真实滚动，让 sticky 标题跟随所属分组，也支持键盘定位。
  useEffect(() => {
    const vp = viewportRef.current
    if (!vp || !rolling || playback !== 'running') return
    const timer = window.setInterval(() => {
      if (cycleHeight.current > 0) vp.scrollTop = (vp.scrollTop + 1) % cycleHeight.current
    }, 1000 / speed)
    return () => window.clearInterval(timer)
  }, [rolling, playback, speed])

  return (
    <div ref={viewportRef} style={{ overflow: 'hidden', ...style }}>
      <div
        ref={contentRef}
        data-playback={playback}
        className={
          rolling && !continuous
            ? 'auto-scroll-content auto-scroll-content--rolling'
            : 'auto-scroll-content'
        }
      >
        {Array.from({ length: copies }, (_, index) => (
          <div key={index} aria-hidden={index > 0 || undefined} style={{ display: 'flow-root' }}>
            {typeof children === 'function' ? children(index > 0) : children}
          </div>
        ))}
      </div>
    </div>
  )
}
