import type { SensorHistoryRow } from '@shared/api/contracts/guards/screen.guards'
import { ChartCanvas } from '@/components/ChartCanvas'
import { useMemo } from 'react'

/** 默认 7 天历史窗口，使用平滑折线和渐变面积。 */
export function HistoryChart({
  data,
  visible,
}: {
  data: SensorHistoryRow | null
  visible: boolean
}) {
  const option = useMemo(() => {
    const points = data?.points ?? []
    if (points.length === 0) return null
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 48, right: 16, top: 32, bottom: 48 },
      xAxis: { type: 'category', data: points.map((p) => p.time) },
      yAxis: { type: 'value', scale: true, name: data?.unit ?? '' },
      series: [
        {
          type: 'line',
          data: points.map((p) => p.value),
          smooth: true,
          symbol: 'none',
          lineStyle: { color: '#39d0a4', width: 1.6 },
          areaStyle: { color: 'rgba(57,208,164,0.1)' },
        },
      ],
    }
  }, [data])

  // 容器 div 常驻:错误态/空态走覆盖层,切换传感器时不再 dispose+init 抖动,
  // 容器内也不放 React 子节点(ECharts init 会清空容器,与 React 争节点会抛 removeChild)
  return (
    <ChartCanvas
      option={option}
      style={{
        width: '100%',
        height: '100%',
        visibility: option && visible ? 'visible' : 'hidden',
      }}
    />
  )
}
