import { etlApi, type EtlSyncStateRow, type RunsSummaryRow, type SyncRunRow } from '@/api/etl'
import { AppTable } from '@/components/AppTable'
import { etlKeys } from '@shared/api/queries'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { formatDateTime } from '@shared/utils/format'
import { useQuery } from '@tanstack/react-query'
import { Card, Flex, Input, Select, Table, Tag, Tooltip, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'

const RUN_STATUS: Record<string, { label: string; color: 'processing' | 'success' | 'error' }> = {
  running: { label: '运行中', color: 'processing' },
  success: { label: '成功', color: 'success' },
  failed: { label: '失败', color: 'error' },
}

/** 作业健康推导:连续失败→error,同步落后/有错误→warning,否则正常。 */
function healthOf(state: EtlSyncStateRow): {
  label: string
  color: 'success' | 'warning' | 'error'
} {
  if (state.consecutiveFailures > 0) return { label: '同步失败', color: 'error' }
  if (state.lagSince) return { label: '同步落后', color: 'warning' }
  if (state.lastError) return { label: '有错误', color: 'warning' }
  return { label: '正常', color: 'success' }
}

const summaryColumns: ColumnsType<RunsSummaryRow> = [
  { title: '作业', dataIndex: 'jobKey', key: 'jobKey' },
  { title: '总轮次', dataIndex: 'totalRuns', key: 'totalRuns' },
  { title: '成功', dataIndex: 'successRuns', key: 'successRuns' },
  { title: '失败', dataIndex: 'failedRuns', key: 'failedRuns' },
  { title: '运行中', dataIndex: 'runningRuns', key: 'runningRuns' },
  {
    title: '平均耗时',
    dataIndex: 'avgDuration',
    key: 'avgDuration',
    render: (_, row) => row.avgDuration ?? '-',
  },
  { title: '累计导入', dataIndex: 'insertedRows', key: 'insertedRows' },
  { title: '累计隔离', dataIndex: 'quarantinedRows', key: 'quarantinedRows' },
]

/** 同步运维:作业健康卡 + 近 30 天摘要 + 运行明细(30s 轮询,后台标签页自动暂停)。 */
export function SyncStatusPage() {
  const states = useQuery({
    queryKey: etlKeys.states(),
    queryFn: ({ signal }) => etlApi.states(signal),
    refetchInterval: 30_000,
  })
  const summary = useQuery({
    queryKey: etlKeys.summary(),
    queryFn: ({ signal }) => etlApi.runsSummary(signal),
    refetchInterval: 30_000,
  })

  return (
    <Flex vertical gap={16}>
      {states.isError || summary.isError ? (
        <Typography.Text type="danger">同步状态加载失败</Typography.Text>
      ) : (states.data ?? []).length === 0 ? (
        <Typography.Text type="secondary">暂无同步状态(Migrator 未运行)</Typography.Text>
      ) : (
        <Flex gap={12} wrap="wrap">
          {(states.data ?? []).map((s) => {
            const health = healthOf(s)
            const sourceAhead = s.lastSourceMaxId != null && s.lastSourceMaxId > s.lastId
            return (
              <Card key={s.jobKey} size="small" style={{ width: 320 }}>
                <Flex align="center" gap={8}>
                  <Typography.Text style={{ fontFamily: 'monospace' }}>{s.jobKey}</Typography.Text>
                  <Tag color={health.color}>{health.label}</Tag>
                </Flex>
                <div>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    水位 {s.lastId}
                    {sourceAhead && (
                      <Typography.Text type="warning" style={{ fontSize: 12 }}>
                        (源端 {s.lastSourceMaxId},差 {(s.lastSourceMaxId ?? 0) - s.lastId})
                      </Typography.Text>
                    )}
                    {' · '}总行数 {s.totalRows}
                  </Typography.Text>
                </div>
                <div>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    最近运行 {formatDateTime(s.lastRunAt)}
                    {s.lastDuration ? `(${s.lastDuration})` : ''} · 最近成功{' '}
                    {formatDateTime(s.lastSuccessAt)}
                  </Typography.Text>
                </div>
                {s.consecutiveFailures > 0 && (
                  <div>
                    <Typography.Text type="danger" style={{ fontSize: 12 }}>
                      连续失败 {s.consecutiveFailures} 次
                    </Typography.Text>
                  </div>
                )}
                {s.lagSince && (
                  <div>
                    <Typography.Text type="warning" style={{ fontSize: 12 }}>
                      自 {formatDateTime(s.lagSince)} 起落后
                    </Typography.Text>
                  </div>
                )}
                {s.lastError && (
                  <Tooltip title={s.lastError}>
                    <div
                      style={{
                        maxWidth: 290,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Typography.Text type="danger" style={{ fontSize: 12 }}>
                        {s.lastError}
                      </Typography.Text>
                    </div>
                  </Tooltip>
                )}
              </Card>
            )
          })}
        </Flex>
      )}

      <Typography.Text strong>近 30 天摘要</Typography.Text>
      <Card size="small">
        <Table<RunsSummaryRow>
          rowKey="jobKey"
          size="small"
          columns={summaryColumns}
          dataSource={summary.data ?? []}
          pagination={false}
        />
      </Card>

      <Typography.Text strong>运行明细</Typography.Text>
      <RunsTable />
    </Flex>
  )
}

function RunsTable() {
  const list = usePagedQuery<SyncRunRow, { jobKey: string; status: string }>({
    queryKey: etlKeys.runs(),
    initialFilters: { jobKey: '', status: '' },
    fetch: (q, signal) => etlApi.runs(q, signal),
    initialPageSize: 10,
  })

  const columns: ColumnsType<SyncRunRow> = [
    {
      title: '开始时间',
      dataIndex: 'startedAt',
      key: 'startedAt',
      width: 170,
      render: (_, row) => formatDateTime(row.startedAt),
    },
    {
      title: '结束时间',
      dataIndex: 'finishedAt',
      key: 'finishedAt',
      width: 170,
      render: (_, row) => formatDateTime(row.finishedAt),
    },
    {
      title: '作业',
      dataIndex: 'jobKey',
      key: 'jobKey',
      width: 140,
      render: (_, row) => (
        <Tooltip title={row.jobKey}>
          <span
            style={{
              display: 'block',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {row.jobKey}
          </span>
        </Tooltip>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 90,
      render: (_, row) => {
        const meta = RUN_STATUS[row.status]
        return meta ? <Tag color={meta.color}>{meta.label}</Tag> : <Tag>{row.status}</Tag>
      },
    },
    {
      title: '源端水位',
      dataIndex: 'sourceMaxIdBefore',
      key: 'sourceMaxIdBefore',
      width: 140,
      render: (_, row) => `${row.sourceMaxIdBefore ?? '-'} → ${row.sourceMaxIdAfter ?? '-'}`,
    },
    {
      title: '数据水位',
      dataIndex: 'watermarkBefore',
      key: 'watermarkBefore',
      width: 140,
      render: (_, row) => `${row.watermarkBefore ?? '-'} → ${row.watermarkAfter ?? '-'}`,
    },
    {
      title: '读取',
      dataIndex: 'readRows',
      key: 'readRows',
      width: 80,
      render: (_, row) => row.readRows ?? '',
    },
    {
      title: '插入',
      dataIndex: 'insertedRows',
      key: 'insertedRows',
      width: 80,
      render: (_, row) => row.insertedRows ?? '',
    },
    {
      title: '跳过',
      dataIndex: 'skippedRows',
      key: 'skippedRows',
      width: 80,
      render: (_, row) => row.skippedRows ?? '',
    },
    {
      title: '隔离',
      dataIndex: 'quarantinedRows',
      key: 'quarantinedRows',
      width: 80,
      render: (_, row) => row.quarantinedRows ?? '',
    },
    {
      title: '错误',
      dataIndex: 'error',
      key: 'error',
      width: 160,
      render: (_, row) =>
        row.error ? (
          <Tooltip title={row.error}>
            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <Typography.Text type="danger" style={{ fontSize: 12 }}>
                {row.error}
              </Typography.Text>
            </div>
          </Tooltip>
        ) : null,
    },
  ]

  return (
    <Flex vertical gap={12}>
      <Flex gap={8}>
        <Input
          size="small"
          style={{ width: 200 }}
          placeholder="作业 Key"
          value={list.draftFilters.jobKey}
          onChange={(e) => list.setDraft({ jobKey: e.target.value })}
          onPressEnter={() => list.commit()}
        />
        <Select
          size="small"
          style={{ width: 130 }}
          value={list.filters.status}
          options={[
            { value: '', label: '全部' },
            { value: 'running', label: '运行中' },
            { value: 'success', label: '成功' },
            { value: 'failed', label: '失败' },
          ]}
          onChange={(v) => list.commit({ status: v })}
        />
      </Flex>
      <AppTable<SyncRunRow>
        rows={list.rows}
        columns={columns}
        loading={list.isPending}
        scroll={{ x: 1330 }}
        pagination={{
          current: list.page,
          pageSize: list.pageSize,
          total: list.total,
          showSizeChanger: true,
          showTotal: (t) => `共 ${t} 条`,
          onChange: (p, ps) => {
            list.setPageSize(ps)
            list.setPage(p)
          },
        }}
      />
    </Flex>
  )
}
