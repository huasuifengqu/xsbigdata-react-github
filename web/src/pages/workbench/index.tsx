import { archivesApi } from '@/api/archives'

import { censusApi } from '@/api/census'

import { devicesApi } from '@/api/devices'

import { INDUSTRIES } from '@/api/perms'

import { screenApi, type MonthCount } from '@/api/screen'

import { useChart } from '@/hooks/useChart'

import type { EChartsOptionLike } from '@/lib/echartsTypes'

import { useAuthStore } from '@/stores/auth'

import { baseKeys, plotKeys, wbKeys } from '@shared/api/queries'

import { useQuery } from '@tanstack/react-query'

import { Card, Flex, Grid, Select, Typography, theme } from 'antd'

import { useMemo, useState } from 'react'

import type { ReactNode } from 'react'

/**
 * 工作台:指标卡(设备/摄像机/控制/报警/品种)+ 产业三图(产值排行/面积/产量)+ 园区介绍
 * + 实时监控读数卡(基地/地块级联,maxAgeHours=0 取最近一条上报)+ 设备运行状态(报警月柱)。
 */

export function WorkbenchPage() {
  // lg 断点三栏(33%/27%/40%),以下纵向堆叠(原 Stack 响应式 direction 等价改写)
  const screens = Grid.useBreakpoint()
  const wide = !!screens.lg
  return (
    <Flex vertical gap={12}>
      <MetricCards />
      <div
        style={{
          display: 'flex',
          flexDirection: wide ? 'row' : 'column',
          gap: 12,
          alignItems: 'stretch',
        }}
      >
        {/* 左栏:产业三图 */}
        <Flex vertical gap={12} style={{ width: wide ? '33%' : '100%', minWidth: 0 }}>
          <ChartCard title="产业产值排行(万)">
            <OutputRankChart />
          </ChartCard>
          <ChartCard title="产业面积(亩)">
            <IndustryAreaChart />
          </ChartCard>
          <ChartCard title="产业产量(吨)">
            <YieldChart />
          </ChartCard>
        </Flex>

        {/* 中栏:园区介绍/视频 */}
        <Flex vertical gap={12} style={{ width: wide ? '27%' : '100%', minWidth: 0 }}>
          <Card size="small" style={{ flexGrow: 1 }} styles={{ body: { padding: 16 } }}>
            <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
              园区介绍
            </Typography.Text>
            <Typography.Paragraph type="secondary" style={{ lineHeight: 1.8, marginBottom: 0 }}>
              锡山区农业数字化综合运营服务平台立足锡山国家现代农业示范区,以数字技术赋能粮油、蔬菜、茶果、花卉、水产、种业、中药七大产业,
              汇聚物联感知、视频监控、生产档案与市场流通数据,为园区管理、经营主体与公众提供一体化数字化服务。
            </Typography.Paragraph>
          </Card>
          <Card
            size="small"
            style={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}
            styles={{
              body: {
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 16,
              },
            }}
          >
            <Typography.Text disabled>园区视频 · 视频接入待部署</Typography.Text>
          </Card>
        </Flex>

        {/* 右栏:实时读数 + 报警月统计 */}
        <Flex vertical gap={12} style={{ width: wide ? '40%' : '100%', minWidth: 0 }}>
          <Card size="small" styles={{ body: { padding: 16 } }}>
            <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
              实时监控读数
            </Typography.Text>
            <LiveReadings />
          </Card>
          <Card size="small" styles={{ body: { padding: 16 } }}>
            <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
              设备运行状态(近 12 月报警)
            </Typography.Text>
            <AlarmMonthlyCard />
          </Card>
        </Flex>
      </div>
    </Flex>
  )
}

function MetricCards() {
  const deviceStatus = useQuery({
    queryKey: wbKeys.deviceStatus(),
    queryFn: ({ signal }) => screenApi.industryScreen.deviceStatus(undefined, signal),
  })
  const cameras = useQuery({
    queryKey: wbKeys.cameras(),
    queryFn: ({ signal }) => devicesApi.cameras.list({ page: 1, pageSize: 1 }, signal),
  })
  const alerts = useQuery({
    queryKey: wbKeys.alerts(),
    queryFn: ({ signal }) => devicesApi.alerts.list({ page: 1, pageSize: 1 }, signal),
  })
  const plants = useQuery({
    queryKey: wbKeys.plants(),
    queryFn: ({ signal }) => censusApi.plants.list({ page: 1, pageSize: 1 }, signal),
  })

  const items: { label: string; value: string | number | undefined; color: string }[] = [
    {
      label: '感知设备总数',
      value: deviceStatus.data
        ? deviceStatus.data.sensorOnline + deviceStatus.data.sensorOffline
        : undefined,
      color: '#3b9ffb',
    },
    { label: '视频数量', value: cameras.data?.total, color: '#ff8400' },
    {
      label: '控制设备总数',
      value: deviceStatus.data
        ? deviceStatus.data.controllerOnline + deviceStatus.data.controllerOffline
        : undefined,
      color: '#3b9ffb',
    },
    { label: '触发报警', value: alerts.data?.total ?? 0, color: '#ff8400' },
    { label: '作物品种数量', value: plants.data?.total ?? 0, color: '#3b9ffb' },
  ]
  return (
    <Flex gap={12} wrap="wrap">
      {items.map((m) => (
        <Card
          key={m.label}
          size="small"
          style={{ flex: '1 1 150px', textAlign: 'center', borderLeft: `4px solid ${m.color}` }}
        >
          <Typography.Title level={3} style={{ color: m.color, margin: 0 }}>
            {m.value ?? '-'}
          </Typography.Title>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {m.label}
          </Typography.Text>
        </Card>
      ))}
    </Flex>
  )
}

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  const { token } = theme.useToken()
  return (
    <Card
      size="small"
      style={{ height: 240 }}
      styles={{ body: { height: '100%', display: 'flex', flexDirection: 'column' } }}
    >
      <Typography.Text
        strong
        style={{ color: token.colorPrimary, display: 'block', marginBottom: 4 }}
      >
        {title}
      </Typography.Text>
      <div style={{ flexGrow: 1, minHeight: 0 }}>{children}</div>
    </Card>
  )
}

function OutputRankChart() {
  const ranks = useQuery({
    queryKey: wbKeys.rank(),
    queryFn: ({ signal }) => screenApi.statistics.outputRankings(signal),
  })
  const option = useMemo<EChartsOptionLike | null>(() => {
    const data = ranks.data ?? []
    if (data.length === 0) return null
    const palette = ['#5B8FF9', '#5AD8A6', '#F6BD16', '#E8684A', '#6DC8EC', '#9270CA', '#FF9D4D']
    return {
      tooltip: { trigger: 'axis', formatter: '{b}: {c}(万)' },
      grid: { left: 70, right: 40, top: 8, bottom: 18 },
      xAxis: { type: 'value', axisLabel: { fontSize: 10 } },
      yAxis: {
        type: 'category',
        inverse: true,
        data: data.map((d) => d.industry),
        axisLabel: { fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          data: data.map((d, i) => ({
            value: d.outputValue,
            itemStyle: { color: palette[i % palette.length] },
          })),
          barMaxWidth: 14,
        },
      ],
    }
  }, [ranks.data])
  return <ChartBox option={option} loading={ranks.isPending} />
}

function IndustryAreaChart() {
  const areas = useQuery({
    queryKey: wbKeys.area(),
    queryFn: ({ signal }) => screenApi.statistics.industryAreas(signal),
  })
  const option = useMemo<EChartsOptionLike | null>(() => {
    const data = areas.data ?? []
    if (data.length === 0) return null
    return {
      tooltip: { trigger: 'axis', formatter: '{b}: {c} 亩' },
      grid: { left: 56, right: 12, top: 12, bottom: 22 },
      xAxis: { type: 'category', data: data.map((d) => d.industry), axisLabel: { fontSize: 10 } },
      yAxis: { type: 'value', axisLabel: { fontSize: 10 } },
      series: [{ type: 'bar', data: data.map((d) => d.area), barMaxWidth: 20 }],
    }
  }, [areas.data])
  return <ChartBox option={option} loading={areas.isPending} />
}

function YieldChart() {
  const [industry, setIndustry] = useState('粮油')
  const trends = useQuery({
    queryKey: wbKeys.yield(industry),
    queryFn: ({ signal }) => screenApi.statistics.annualTrends(industry, signal),
  })
  const option = useMemo<EChartsOptionLike | null>(() => {
    const data = trends.data ?? []
    if (data.length === 0) return null
    return {
      tooltip: { trigger: 'axis', formatter: '{b}: {c} 吨' },
      grid: { left: 44, right: 12, top: 12, bottom: 22 },
      xAxis: {
        type: 'category',
        data: data.map((d) => String(d.year)),
        axisLabel: { fontSize: 10 },
      },
      yAxis: { type: 'value', scale: true, axisLabel: { fontSize: 10 } },
      series: [{ type: 'line', smooth: true, data: data.map((d) => d.yield) }],
    }
  }, [trends.data])
  return (
    <div style={{ position: 'relative', height: '100%' }}>
      <div style={{ position: 'absolute', top: 0, right: 0, zIndex: 2 }}>
        <div style={{ marginBottom: 4 }}>
          <Typography.Text>产业</Typography.Text>
        </div>
        <Select
          size="small"
          style={{ width: 100 }}
          value={industry}
          onChange={(v) => setIndustry(v)}
          options={INDUSTRIES.map((i) => ({ value: i, label: i }))}
        />
      </div>
      <ChartBox option={option} loading={trends.isPending} />
    </div>
  )
}

/** 实时监控读数:基地/地块级联 → map-nodes(maxAgeHours=0)读数卡。 */
function LiveReadings() {
  const me = useAuthStore((s) => s.me)
  const bases = useQuery({
    queryKey: baseKeys.items(),
    queryFn: ({ signal }) => archivesApi.bases.items(signal),
  })
  const [baseId, setBaseId] = useState<number | null>(null)
  const [plotName, setPlotName] = useState<string>('')

  // 默认值渲染期推导:基地 = 当前基地 → 第一项;地块 = 第一项
  const effectiveBaseId = baseId ?? me?.scope.currentBaseId ?? bases.data?.[0]?.id ?? null
  const plots = useQuery({
    queryKey: plotKeys.itemsByBase(effectiveBaseId),
    queryFn: ({ signal }) => devicesApi.plots.items(signal),
    enabled: effectiveBaseId != null,
  })
  const effectivePlotName = plotName || plots.data?.[0]?.name || ''

  const nodes = useQuery({
    queryKey: wbKeys.nodes(effectiveBaseId),
    queryFn: ({ signal }) =>
      screenApi.industryScreen.mapNodes(
        effectiveBaseId != null ? { baseId: effectiveBaseId, maxAgeHours: 0 } : { maxAgeHours: 0 },
        signal,
      ),
    enabled: effectiveBaseId != null,
  })

  const cards = (nodes.data ?? [])
    .filter((n) => (effectivePlotName ? (n.plotName ?? '').includes(effectivePlotName) : true))
    .flatMap((n) => n.sensors.filter((s) => s.latest !== null).map((s) => ({ node: n, s })))

  const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2))

  return (
    <Flex vertical gap={12}>
      <Flex gap={8}>
        <div>
          <div style={{ marginBottom: 4 }}>
            <Typography.Text>基地</Typography.Text>
          </div>
          <Select
            size="small"
            style={{ width: 180 }}
            placeholder="基地"
            {...(effectiveBaseId != null ? { value: effectiveBaseId } : {})}
            onChange={(v) => {
              setBaseId(Number(v))
              setPlotName('')
            }}
            options={(bases.data ?? []).map((b) => ({ value: b.id, label: b.name }))}
          />
        </div>
        <div>
          <div style={{ marginBottom: 4 }}>
            <Typography.Text>地块</Typography.Text>
          </div>
          <Select
            size="small"
            style={{ width: 180 }}
            placeholder="地块"
            {...(effectivePlotName ? { value: effectivePlotName } : {})}
            onChange={(v) => setPlotName(v)}
            options={(plots.data ?? []).map((p) => ({ value: p.name, label: p.name }))}
          />
        </div>
      </Flex>
      {/* 原响应式网格(xs 1 列/sm 2 列/md 3 列)以 auto-fill 等价改写 */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: 8,
          maxHeight: 260,
          overflow: 'auto',
        }}
      >
        {cards.map(({ node, s }) => (
          <div
            key={s.id}
            style={{ background: '#0ac8b6', color: '#fff', borderRadius: 6, padding: '8px 12px' }}
          >
            <div
              style={{
                fontSize: 12,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {s.name}
            </div>
            <Typography.Title level={4} style={{ margin: 0 }}>
              {s.latest !== null ? fmt(s.latest) : '-'}
            </Typography.Title>
            <Typography.Text style={{ fontSize: 12 }}>{s.unit ?? ''}</Typography.Text>
            <div
              style={{
                fontSize: 12,
                opacity: 0.85,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {node.name}
            </div>
          </div>
        ))}
      </div>
      {cards.length === 0 && nodes.isSuccess && (
        <Typography.Text type="secondary">所选地块暂无传感器读数</Typography.Text>
      )}
    </Flex>
  )
}

function AlarmMonthlyCard() {
  const monthly = useQuery({
    queryKey: wbKeys.alarmMonthly(),
    queryFn: ({ signal }) => screenApi.industryScreen.alarmMonthly(undefined, signal),
  })
  return <AlarmBars data={monthly.data ?? []} />
}

function AlarmBars({ data }: { data: MonthCount[] }) {
  const option = useMemo<EChartsOptionLike | null>(() => {
    if (data.length === 0) return null
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 36, right: 10, top: 12, bottom: 22 },
      xAxis: {
        type: 'category',
        data: data.map((d) => d.month.slice(2)),
        axisLabel: { fontSize: 10 },
      },
      yAxis: { type: 'value', axisLabel: { fontSize: 10 } },
      series: [
        {
          type: 'bar',
          data: data.map((d) => d.count),
          itemStyle: { color: '#409eff' },
          barMaxWidth: 18,
        },
      ],
    }
  }, [data])
  return <ChartBox option={option} loading={data.length === 0} />
}

function ChartBox({ option, loading }: { option: EChartsOptionLike | null; loading?: boolean }) {
  const { containerRef } = useChart(option)
  if (loading)
    return (
      <div style={{ textAlign: 'center', paddingTop: 64 }}>
        <Typography.Text type="secondary">加载中…</Typography.Text>
      </div>
    )
  if (!option)
    return (
      <div style={{ textAlign: 'center', paddingTop: 64 }}>
        <Typography.Text disabled>暂无数据</Typography.Text>
      </div>
    )
  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
}
