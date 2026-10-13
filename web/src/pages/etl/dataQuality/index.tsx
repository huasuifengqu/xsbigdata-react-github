import { etlApi, QUALITY_METRICS } from '@/api/etl'
import type { QualityDetailRow } from '@/api/etl'
import { PagedTable } from '@/components/PagedTable'
import { useChart } from '@/hooks/useChart'
import { dataQualityKeys } from '@shared/api/queries'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { formatDateTime } from '@shared/utils/format'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Flex, InputNumber, Typography, theme } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMemo, useState } from 'react'

/** 数据质量:指标卡片点选 + 柱状图 + 明细表(只读;days 边界 1..90 由 InputNumber
 * min/max 接管,越界值另由服务端钳制兜底)。 */
export function DataQualityPage() {
  const { token } = theme.useToken()
  const [days, setDays] = useState(30)
  const [daysDraft, setDaysDraft] = useState(30)
  const [activeMetric, setActiveMetric] = useState('no-data')

  const summary = useQuery({
    queryKey: dataQualityKeys.summary(days),
    queryFn: ({ signal }) => etlApi.quality.summary(days, signal),
  })

  const option = useMemo(() => {
    const rows = summary.data ?? []
    if (rows.length === 0) return null
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 40, right: 16, top: 24, bottom: 70 },
      xAxis: {
        type: 'category',
        data: rows.map((r) => QUALITY_METRICS[r.metric]?.label ?? r.metric),
        axisLabel: { rotate: 30 },
      },
      yAxis: { type: 'value' },
      series: [{ type: 'bar', data: rows.map((r) => r.count), barMaxWidth: 40 }],
    }
  }, [summary.data])
  const { containerRef } = useChart(option)

  return (
    <Flex vertical gap={16}>
      <Flex align="center" gap={8}>
        <InputNumber
          size="small"
          style={{ width: 120 }}
          min={1}
          max={90}
          placeholder="统计天数"
          value={daysDraft}
          // 清空(null)兜回默认 1;越界交给 min/max 与 antd 失焦校正,不再手写钳制
          // (旧 Math.min/max + || 1 会抢改用户输入的 0/空串)
          onChange={(v) => setDaysDraft(v ?? 1)}
        />
        <Button onClick={() => setDays(daysDraft)}>刷新</Button>
      </Flex>

      {summary.isError ? (
        <Alert type="error" title="质量指标加载失败" />
      ) : (
        <Flex gap={8} wrap="wrap">
          {(summary.data ?? []).map((r) => {
            const meta = QUALITY_METRICS[r.metric]
            const active = activeMetric === r.metric
            return (
              // 语义按钮卡片(类负责剥 UA 按钮外观并保留键盘焦点环,见 global.css):
              // 选中态除边框色外再以 aria-pressed 供读屏感知,键盘可达性由原生 button 承担
              <button
                key={r.metric}
                type="button"
                className="semantic-card-button"
                aria-pressed={active}
                onClick={() => setActiveMetric(r.metric)}
                style={{
                  padding: 12,
                  width: 150,
                  boxSizing: 'border-box',
                  textAlign: 'left',
                  background: token.colorBgContainer,
                  border: active
                    ? `2px solid ${token.colorPrimary}`
                    : `1px solid ${token.colorBorderSecondary}`,
                  borderRadius: token.borderRadius,
                }}
              >
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {meta?.label ?? r.metric}
                </Typography.Text>
                <Typography.Title
                  level={4}
                  style={{
                    margin: 0,
                    color: r.count > 0 ? token.colorWarning : token.colorTextDisabled,
                  }}
                >
                  {r.count}
                </Typography.Title>
              </button>
            )
          })}
        </Flex>
      )}

      <Card size="small">
        <div ref={containerRef} style={{ width: '100%', height: 300 }} />
      </Card>

      <Typography.Text strong>
        明细:{QUALITY_METRICS[activeMetric]?.label ?? activeMetric}
      </Typography.Text>
      <DetailTable metric={activeMetric} days={days} />
    </Flex>
  )
}

function DetailTable({ metric, days }: { metric: string; days: number }) {
  const list = usePagedQuery<QualityDetailRow, Record<string, never>>({
    // days 参与请求,必须进 key:否则切换统计天数后明细表命中旧缓存
    queryKey: dataQualityKeys.detail(metric, days),
    initialFilters: {},
    initialPageSize: 20,
    fetch: (q, signal) => etlApi.quality.detail({ ...q, metric, days }, signal),
  })

  const columns: ColumnsType<QualityDetailRow> = [
    {
      title: '主体',
      dataIndex: 'subject',
      key: 'subject',
      width: 160,
      ellipsis: true,
    },
    {
      title: '指标',
      dataIndex: 'metric',
      key: 'metric',
      width: 140,
      render: (_, row) => (row.metric ? (QUALITY_METRICS[row.metric]?.label ?? row.metric) : ''),
    },
    {
      title: '时间',
      dataIndex: 'at',
      key: 'at',
      width: 170,
      render: (_, row) => formatDateTime(row.at),
    },
    {
      title: '详情',
      dataIndex: 'detail',
      key: 'detail',
      width: 240,
      ellipsis: true,
    },
  ]

  return (
    <PagedTable<QualityDetailRow>
      // 行型无 id 字段:主体+指标作自然键(同一主体同一指标仅一条明细)
      rowKey={(r) => `${r.subject}|${r.metric ?? ''}`}
      rows={list.rows}
      columns={columns}
      loading={list.isPending}
      page={list.page}
      pageSize={list.pageSize}
      total={list.total}
      onPageChange={(pg, ps) => {
        list.setPageSize(ps)
        list.setPage(pg)
      }}
    />
  )
}
