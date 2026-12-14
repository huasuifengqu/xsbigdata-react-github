import { screenApi } from '@/api/screen'
import { sensorHistoryOption } from '@/lib/industryCharts'
import { screenKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { ChartBox, Centered, Panel } from '../parts'

/**
 * 历史数据曲线面板(R3-4 拆解自 IndustryDetailScreen.tsx;默认 7 天窗口,≤500 采样点),
 * 自取数(sensor-history)，在对应产业的侧栏显示。
 */
export function HistoryPanel({
  sensorId,
  name,
  unit,
}: {
  sensorId: number
  name: string
  unit: string | null
}) {
  const history = useQuery({
    queryKey: screenKeys.sensorHistory(sensorId),
    refetchInterval: 60000,
    queryFn: ({ signal }) => screenApi.industryScreen.sensorHistory(sensorId, signal),
  })
  const option = useMemo(
    () => sensorHistoryOption(history.data?.points ?? [], name, unit),
    [history.data, name, unit],
  )
  return (
    <Panel title="历史数据曲线">
      {history.isError ? (
        <Centered>历史数据加载失败</Centered>
      ) : !option ? (
        <Centered>暂无历史数据</Centered>
      ) : (
        <ChartBox option={option} />
      )}
    </Panel>
  )
}
