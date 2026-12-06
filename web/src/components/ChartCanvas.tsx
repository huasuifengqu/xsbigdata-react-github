import { useChart } from '@/hooks/useChart'
import type { EChartsOptionLike } from '@/lib/echartsTypes'
import type { CSSProperties } from 'react'

export function ChartCanvas({
  option,
  style,
}: {
  option: EChartsOptionLike | null
  style: CSSProperties
}) {
  const { containerRef } = useChart(option)
  return <div ref={containerRef} style={style} />
}
