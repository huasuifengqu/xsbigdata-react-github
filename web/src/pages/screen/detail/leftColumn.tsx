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
  children,
}: {
  industry: string
  isZy: boolean
  isLiangyou: boolean
  children?: React.ReactNode
}) {
  const variety = useQuery({
    queryKey: screenKeys.variety(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.varietyOccupation(industry, signal),
  })
  const deviceStatus = useQuery({
    queryKey: screenKeys.deviceStatus(industry),
    refetchInterval: 60_000,
    queryFn: ({ signal }) => screenApi.industryScreen.deviceStatus(industry, signal),
    enabled: isZy || isLiangyou,
  })
  const alarmMonthly = useQuery({
    queryKey: screenKeys.alarmMonthly(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.alarmMonthly(industry, signal),
    enabled: isZy || isLiangyou,
  })

  return (
    <div className="industry-side">
      <Panel title={`${industry === '水产' ? '养殖' : '种植'}种类占比`}>
        <VarietyPie data={variety.data ?? []} />
      </Panel>
      {children}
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
  if (data.length > 0 && data.every((d) => !d.name || d.name === '未分类')) {
    const total = data.reduce((sum, d) => sum + d.area, 0)
    return (
      <div className="variety-empty">
        <span title={'未分类面积 ' + total + ' 亩'}>暂无种类明细</span>
      </div>
    )
  }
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
