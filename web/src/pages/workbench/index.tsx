import { adminApi, type NoticeItem } from '@/api/admin'

import { archivesApi } from '@/api/archives'

import { censusApi } from '@/api/census'

import { devicesApi } from '@/api/devices'

import { INDUSTRIES } from '@/api/perms'

import { screenApi } from '@/api/screen'

import { QueryFailure } from '@/components/QueryFailure'
import { SectionCard } from '@/components/SectionCard'

import type { EChartsOptionLike } from '@/lib/echartsTypes'

import {
  ALARM_BAR,
  CHART_SERIES,
  LIVE_ROW_BG,
  METRIC_ACCENT,
  METRIC_WARN,
  VIDEO_PLACEHOLDER_BG,
} from '@/lib/palette'

import { useAuthStore } from '@/stores/auth'

import { baseKeys, plotKeys, settingKeys, wbKeys } from '@shared/api/queries'

import { useQuery, type UseQueryResult } from '@tanstack/react-query'

import { Button, Card, Col, Flex, Modal, Row, Select, Typography, theme } from 'antd'

import { lazy, Suspense, useMemo, useState } from 'react'

const ChartCanvas = lazy(() =>
  import('@/components/ChartCanvas').then((m) => ({ default: m.ChartCanvas })),
)

/**
 * 工作台:指标卡(设备/摄像机/控制/报警/品种)+ 三栏(产业三图 / 园区介绍+视频 /
 * 园区公告+实时监控+设备运行状态)。读数 = 基地/地块级联,maxAgeHours=0 取最近一条上报。
 * 三栏结构对齐老版 dashboard/workbench;固定色值统一取 lib/palette,卡片外壳统一走 SectionCard。
 */

/** 千分位展示(12345678 → 12,345,678),最多两位小数。 */
const fmtNumber = (v: number) => v.toLocaleString('zh-CN', { maximumFractionDigits: 2 })

/** 数值轴紧凑形态:绝对值 ≥ 1 万折成"万",否则千分位。 */
const fmtAxis = (v: number) =>
  Math.abs(v) >= 10_000 ? `${Number((v / 10_000).toFixed(2))}万` : fmtNumber(v)

/** 图表卡外框:同栏图表等分高度(最低 240),三栏底边因此对齐。 */
const chartCardStyle = {
  flexGrow: 1,
  minHeight: 240,
  display: 'flex',
  flexDirection: 'column',
} as const

const chartBodyStyle = { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 } as const

export function WorkbenchPage() {
  return (
    <Flex vertical gap={12}>
      <MetricCards />
      {/* 三栏:lg 以下纵向堆叠,以上 7/9/8(图表列略宽于老版 3/12,读数不再被挤成单列) */}
      <Row gutter={[12, 12]} align="stretch">
        <Col xs={24} lg={7} style={{ display: 'flex', flexDirection: 'column' }}>
          <Flex vertical gap={12} style={{ flex: 1 }}>
            <SectionCard
              title="产业产值排行(万元)"
              style={chartCardStyle}
              bodyStyle={chartBodyStyle}
            >
              <OutputRankChart />
            </SectionCard>
            <SectionCard title="产业面积(亩)" style={chartCardStyle} bodyStyle={chartBodyStyle}>
              <IndustryAreaChart />
            </SectionCard>
            <YieldCard />
          </Flex>
        </Col>

        <Col xs={24} lg={9} style={{ display: 'flex', flexDirection: 'column' }}>
          <Flex vertical gap={12} style={{ flex: 1 }}>
            <SectionCard title="园区介绍">
              <Typography.Paragraph
                type="secondary"
                style={{ lineHeight: 1.9, marginBottom: 0, maxHeight: 420, overflow: 'auto' }}
              >
                锡山区农业数字化综合运营服务平台立足锡山国家现代农业示范区,以数字技术赋能粮油、蔬菜、茶果、花卉、水产、种业、中药七大产业,
                汇聚物联感知、视频监控、生产档案与市场流通数据,为园区管理、经营主体与公众提供一体化数字化服务。
              </Typography.Paragraph>
            </SectionCard>
            <SectionCard
              title="园区视频"
              style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', minHeight: 240 }}
              bodyStyle={{ flex: 1, display: 'flex' }}
            >
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 6,
                  background: VIDEO_PLACEHOLDER_BG,
                  color: '#9ca3af',
                }}
              >
                视频接入待部署
              </div>
            </SectionCard>
          </Flex>
        </Col>

        <Col xs={24} lg={8} style={{ display: 'flex', flexDirection: 'column' }}>
          <Flex vertical gap={12} style={{ flex: 1 }}>
            <NoticeCard />
            <LiveMonitorCard />
            <SectionCard
              title="设备运行状态(近 12 月报警)"
              style={chartCardStyle}
              bodyStyle={chartBodyStyle}
            >
              <AlarmMonthlyCard />
            </SectionCard>
          </Flex>
        </Col>
      </Row>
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

  const items = [
    {
      label: '感知设备总数',
      unit: '个',
      value: deviceStatus.data
        ? deviceStatus.data.sensorOnline + deviceStatus.data.sensorOffline
        : undefined,
      accent: METRIC_ACCENT,
      query: deviceStatus,
    },
    {
      label: '视频数量',
      unit: '个',
      value: cameras.data?.total,
      accent: METRIC_ACCENT,
      query: cameras,
    },
    {
      label: '控制设备总数',
      unit: '个',
      value: deviceStatus.data
        ? deviceStatus.data.controllerOnline + deviceStatus.data.controllerOffline
        : undefined,
      accent: METRIC_WARN,
      query: deviceStatus,
    },
    {
      label: '触发报警',
      unit: '次',
      value: alerts.data?.total,
      accent: METRIC_WARN,
      query: alerts,
    },
    {
      label: '作物品种数量',
      unit: '种',
      value: plants.data?.total,
      accent: METRIC_WARN,
      query: plants,
    },
  ]
  return (
    <Flex gap={12} wrap="wrap">
      {items.map((m) => (
        <Card
          key={m.label}
          size="small"
          style={{ flex: '1 1 150px', textAlign: 'center' }}
          styles={{ body: { padding: '12px 8px' } }}
        >
          {m.query.isError ? (
            <Button
              type="link"
              size="small"
              loading={m.query.isFetching}
              aria-label={`重试加载${m.label}`}
              onClick={() => void m.query.refetch()}
            >
              加载失败，重试
            </Button>
          ) : m.value === undefined ? (
            <Typography.Text type="secondary" role="status">
              {m.query.isPending ? '加载中…' : '暂无数据'}
            </Typography.Text>
          ) : (
            <Typography.Title level={3} style={{ color: m.accent, margin: 0 }}>
              <span>{m.value}</span>
              <Typography.Text style={{ fontSize: 12, color: m.accent, marginInlineStart: 2 }}>
                {m.unit}
              </Typography.Text>
            </Typography.Title>
          )}
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {m.label}
          </Typography.Text>
        </Card>
      ))}
    </Flex>
  )
}

/** 园区公告(轻量版):列表点开看正文,维护入口在系统设置。 */
function NoticeCard() {
  const { token } = theme.useToken()
  const notices = useQuery({
    queryKey: settingKeys.notices(),
    queryFn: ({ signal }) => adminApi.settings.notices.get(signal),
  })
  const [active, setActive] = useState<NoticeItem | null>(null)
  const items = notices.data ?? []

  return (
    <SectionCard title="园区公告">
      {items.length === 0 ? (
        <Typography.Text type="secondary">暂无公告</Typography.Text>
      ) : (
        <div style={{ maxHeight: 180, overflow: 'auto' }}>
          {items.map((n, i) => (
            <button
              key={`${i}-${n.title}`}
              type="button"
              className="semantic-card-button"
              onClick={() => setActive(n)}
              style={{
                display: 'flex',
                width: '100%',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '6px 4px',
                textAlign: 'left',
              }}
            >
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {n.title}
              </span>
              <span style={{ flexShrink: 0, fontSize: 12, color: token.colorTextSecondary }}>
                {n.date}
              </span>
            </button>
          ))}
        </div>
      )}
      <Modal
        open={active !== null}
        title={active?.title}
        footer={null}
        width={720}
        destroyOnHidden
        onCancel={() => setActive(null)}
      >
        <div style={{ maxHeight: '60vh', overflow: 'auto', lineHeight: 1.9 }}>
          {active?.content || '该公告无正文'}
        </div>
      </Modal>
    </SectionCard>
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
    return {
      tooltip: { trigger: 'axis', valueFormatter: (v) => `${fmtNumber(Number(v))} 万元` },
      grid: { left: 12, right: 16, top: 8, bottom: 8, containLabel: true },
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
            itemStyle: { color: CHART_SERIES[i % CHART_SERIES.length] },
          })),
          barMaxWidth: 14,
        },
      ],
    }
  }, [ranks.data])
  return <ChartBox option={option} query={ranks} errorTitle="产业产值排行加载失败" />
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
      tooltip: { trigger: 'axis', valueFormatter: (v) => `${fmtNumber(Number(v))} 亩` },
      grid: { left: 12, right: 12, top: 12, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: data.map((d) => d.industry), axisLabel: { fontSize: 10 } },
      yAxis: { type: 'value', axisLabel: { fontSize: 10, formatter: (v) => fmtAxis(v) } },
      series: [
        {
          type: 'bar',
          data: data.map((d) => d.area),
          itemStyle: { color: CHART_SERIES[1] },
          barMaxWidth: 20,
        },
      ],
    }
  }, [areas.data])
  return <ChartBox option={option} query={areas} errorTitle="产业面积加载失败" />
}

/** 产业产量卡:卡头挂产业下拉,切换即按新产业重拉年趋势。 */
function YieldCard() {
  const [industry, setIndustry] = useState('粮油')
  const trends = useQuery({
    queryKey: wbKeys.yield(industry),
    queryFn: ({ signal }) => screenApi.statistics.industryYields(industry, signal),
  })
  const option = useMemo<EChartsOptionLike | null>(() => {
    const data = trends.data ?? []
    if (!data.length) return null
    return {
      tooltip: {
        trigger: 'axis',
        renderMode: 'richText',
        valueFormatter: (v) => `${fmtNumber(Number(v))} ${data[0]?.unit}`,
      },
      grid: { left: 12, right: 12, top: 12, bottom: 8, containLabel: true },
      xAxis: {
        type: 'category',
        data: data.map((d) => String(d.year)),
        axisLabel: { fontSize: 10 },
      },
      yAxis: { type: 'value', axisLabel: { fontSize: 10, formatter: (v) => fmtAxis(v) } },
      series: [
        {
          type: 'bar',
          data: data.map((d) => d.yield),
          itemStyle: { color: CHART_SERIES[2] },
          barMaxWidth: 20,
        },
      ],
    }
  }, [trends.data])

  return (
    <SectionCard
      title={
        <span>
          产业产量
          <Typography.Text type="secondary" style={{ fontSize: 12, marginInlineStart: 8 }}>
            {trends.data?.[0]?.unit}
          </Typography.Text>
        </span>
      }
      extra={
        <Select
          size="small"
          style={{ width: 96 }}
          value={industry}
          onChange={(v) => setIndustry(v)}
          options={INDUSTRIES.map((i) => ({ value: i, label: i }))}
        />
      }
      style={chartCardStyle}
      bodyStyle={chartBodyStyle}
    >
      <ChartBox
        option={option}
        query={trends}
        errorTitle="年度产量加载失败"
        emptyText="暂无年度产量数据"
      />
    </SectionCard>
  )
}

/** 实时监控卡:卡头挂基地/地块级联,主体为紧凑读数行(名称/数值/单位)。 */
function LiveMonitorCard() {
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

  const nodeFilters =
    effectiveBaseId != null ? { baseId: effectiveBaseId, maxAgeHours: 0 } : { maxAgeHours: 0 }
  const nodes = useQuery({
    queryKey: wbKeys.nodes(effectiveBaseId, nodeFilters.maxAgeHours),
    queryFn: ({ signal }) => screenApi.industryScreen.mapNodes(nodeFilters, signal),
    enabled: effectiveBaseId != null,
  })

  const cards = (nodes.data ?? [])
    .filter((n) => (effectivePlotName ? (n.plotName ?? '').includes(effectivePlotName) : true))
    .flatMap((n) => n.sensors.filter((s) => s.latest !== null).map((s) => ({ node: n, s })))

  const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2))

  return (
    <SectionCard
      title="实时监控"
      extra={
        <Flex gap={8}>
          <Select
            size="small"
            style={{ width: 104 }}
            placeholder="基地"
            {...(effectiveBaseId != null ? { value: effectiveBaseId } : {})}
            onChange={(v) => {
              setBaseId(Number(v))
              setPlotName('')
            }}
            options={(bases.data ?? []).map((b) => ({ value: b.id, label: b.name }))}
          />
          <Select
            size="small"
            style={{ width: 104 }}
            placeholder="地块"
            {...(effectivePlotName ? { value: effectivePlotName } : {})}
            onChange={(v) => setPlotName(v)}
            options={(plots.data ?? []).map((p) => ({ value: p.name, label: p.name }))}
          />
        </Flex>
      }
    >
      <div style={{ maxHeight: 300, overflow: 'auto' }}>
        {cards.map(({ node, s }) => (
          <Flex
            key={s.id}
            align="center"
            title={node.name}
            style={{
              background: LIVE_ROW_BG,
              color: '#fff',
              borderRadius: 6,
              padding: '6px 10px',
              marginBottom: 8,
            }}
          >
            <span
              style={{
                flex: '0 0 60%',
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {s.name}
            </span>
            <span style={{ flex: '0 0 20%', textAlign: 'right' }}>
              {s.latest !== null ? fmt(s.latest) : '-'}
            </span>
            <span style={{ flex: '0 0 20%', textAlign: 'right' }}>{s.unit ?? ''}</span>
          </Flex>
        ))}
        {cards.length === 0 && nodes.isSuccess && (
          <Typography.Text type="secondary">所选地块暂无传感器读数</Typography.Text>
        )}
      </div>
    </SectionCard>
  )
}

function AlarmMonthlyCard() {
  const monthly = useQuery({
    queryKey: wbKeys.alarmMonthly(),
    queryFn: ({ signal }) => screenApi.industryScreen.alarmMonthly(undefined, signal),
  })
  const option = useMemo<EChartsOptionLike | null>(() => {
    const data = monthly.data ?? []
    // 全零序列(近 12 月无报警)出空态,免得画一排空柱;空数组 every 亦为真,同样落空态
    if (data.every((d) => d.count === 0)) return null
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 12, right: 12, top: 12, bottom: 8, containLabel: true },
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
          itemStyle: { color: ALARM_BAR },
          barMaxWidth: 18,
        },
      ],
    }
  }, [monthly.data])
  return (
    <ChartBox
      option={option}
      query={monthly}
      errorTitle="月度报警加载失败"
      emptyText="近 12 月无报警记录"
    />
  )
}

/**
 * 图表容器:容器 div 常驻,加载中/空态走覆盖层。
 * 早前三个分支各返回同位置的裸 div,React 会跨分支复用同一个 DOM 节点——ECharts init 会清空
 * 容器里的 React 子节点,随后 React 再删这些节点就抛 "removeChild: not a child of this node",
 * 整页被路由错误边界替换成"页面加载失败"(产业产量来回切换即可复现)。容器无 React 子节点后
 * ECharts 与 React 不再争同一批节点,实例也只 init 一次。
 */
function ChartBox({
  option,
  query,
  errorTitle,
  emptyText = '暂无数据',
}: {
  option: EChartsOptionLike | null
  query: Pick<UseQueryResult, 'isPending' | 'isError' | 'isFetching' | 'refetch'>
  errorTitle: string
  emptyText?: string
}) {
  const { token } = theme.useToken()
  const showStatus = query.isError || query.isPending || !option
  return (
    <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex' }}>
      <Suspense
        fallback={
          !showStatus && (
            <Typography.Text type="secondary" role="status">
              图表加载中…
            </Typography.Text>
          )
        }
      >
        <ChartCanvas option={option} style={{ flex: 1, minWidth: 0, minHeight: 0 }} />
      </Suspense>
      {showStatus && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: token.colorBgContainer,
          }}
        >
          {query.isError ? (
            <QueryFailure
              title={errorTitle}
              retry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          ) : query.isPending ? (
            <Typography.Text type="secondary" role="status">
              加载中…
            </Typography.Text>
          ) : (
            <Typography.Text disabled>{emptyText}</Typography.Text>
          )}
        </div>
      )}
    </div>
  )
}
