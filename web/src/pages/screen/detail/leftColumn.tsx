import { screenApi } from '@/api/screen'
import { alarmMonthlyBarOption, deviceDonutsOption, varietyPieOption } from '@/lib/industryCharts'
import { screenKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { ChartBox, Centered, Panel } from '../parts'

/**
 * 详情左栏(R3-4 拆解自 IndustryDetailScreen.tsx):种类占比 / 设备状态 / 报警月统计,
 * 自取数(variety 恒取;设备状态与报警月仅种业系/粮油启用)。
 */
export function DetailLeftColumn({
  industry,
  isZy,
  isLiangyou,
}: {
  industry: string
  isZy: boolean
  isLiangyou: boolean
}) {
  const variety = useQuery({
    queryKey: screenKeys.variety(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.varietyOccupation(industry, signal),
  })
  const deviceStatus = useQuery({
    queryKey: screenKeys.deviceStatus(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.deviceStatus(industry, signal),
    enabled: isZy || isLiangyou,
  })
  const alarmMonthly = useQuery({
    queryKey: screenKeys.alarmMonthly(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.alarmMonthly(industry, signal),
    enabled: isZy || isLiangyou,
  })

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        width: '23.5%',
        flexShrink: 0,
        minHeight: 0,
      }}
    >
      <Panel title={`${industry === '水产' ? '养殖' : '种植'}种类占比`}>
        <VarietyPie data={variety.data ?? []} />
      </Panel>
      {(isZy || isLiangyou) && (
        <Panel title="设备状态统计">
          <DeviceDonuts data={deviceStatus.data} />
        </Panel>
      )}
      {(isZy || isLiangyou) && (
        <Panel title="报警月统计">
          <AlarmMonthlyBar data={alarmMonthly.data ?? []} />
        </Panel>
      )}
    </div>
  )
}

function VarietyPie({ data }: { data: { name: string; area: number }[] }) {
  const option = useMemo(() => varietyPieOption(data), [data])
  return <ChartBox option={option} />
}

function DeviceDonuts({
  data,
}: {
  data:
    | {
        sensorOnline: number
        sensorOffline: number
        controllerOnline: number
        controllerOffline: number
      }
    | null
    | undefined
}) {
  const option = useMemo(() => deviceDonutsOption(data), [data])
  if (!option) return <Centered>暂无设备数据</Centered>
  return <ChartBox option={option} />
}

function AlarmMonthlyBar({ data }: { data: { month: string; count: number }[] }) {
  const option = useMemo(() => alarmMonthlyBarOption(data), [data])
  return <ChartBox option={option} />
}
