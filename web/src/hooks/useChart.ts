import { useEffect, useRef, useState } from 'react'
import echarts from '../lib/echarts'

import type { EChartsOptionLike } from '../lib/echartsTypes'

/**
 * ECharts 生命周期收口(挂载 init、option 变更 setOption、ResizeObserver 自适应、卸载 dispose):
 * containerRef 为 callback ref——容器允许条件渲染(数据就绪后才挂载 div 的场景),挂载即 init,
 * 不依赖"组件首挂时 div 已存在";option 建议调用方 useMemo<EChartsOptionLike | null>,
 * 字面量构造点获得拼写检查,避免每帧重建。
 */
export function useChart(
  option: EChartsOptionLike | null,
  opts?: {
    notMerge?: boolean
    onReady?: (chart: echarts.ECharts) => void
  },
) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const onReadyRef = useRef<((chart: echarts.ECharts) => void) | undefined>(undefined)

  // 声明顺序即执行顺序:先同步 onReady 回调,再走 init effect
  useEffect(() => {
    onReadyRef.current = opts?.onReady
  })

  useEffect(() => {
    if (!el) return
    const chart = echarts.init(el)
    chartRef.current = chart
    onReadyRef.current?.(chart)
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(el)
    return () => {
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [el])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || option === null) return
    // 受检面 → echarts 核心 option 的单一边界转换(运行时结构兼容,拼写检查已在构造点完成)
    chart.setOption(option as echarts.EChartsCoreOption, { notMerge: opts?.notMerge ?? false })
  }, [option, opts?.notMerge, el])

  return { containerRef: setEl, chartRef }
}
