import { etlApi, type QuarantineRow } from '@/api/etl'
import { PERMS } from '@/api/perms'
import { AppTable } from '@/components/AppTable'
import { Can } from '@/components/Can'
import { toast } from '@/stores/toast'
import { apiErrorMessage } from '@shared/api/http'
import { quarantineKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { busyModalClose } from '@shared/utils/dialogClose'
import { formatDateTime } from '@shared/utils/format'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Flex,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { Dayjs } from 'dayjs'
import { useMemo, useState } from 'react'

const REASONS = [
  { value: 'unmapped-device', label: '未映射设备' },
  { value: 'bad-value', label: '坏值' },
  { value: 'time-out-of-range', label: '时间越界' },
]
const STATUSES = [
  { value: 'pending', label: '待处置' },
  { value: 'claimed', label: '已认领' },
  { value: 'ignored', label: '已忽略' },
  { value: 'replayed', label: '已重放' },
]
const reasonLabel = (v: string) => REASONS.find((r) => r.value === v)?.label ?? v
const statusLabel = (v: string) => STATUSES.find((r) => r.value === v)?.label ?? v
/** 状态 → Tag 预设色:pending 警示黄、claimed 进行中蓝、ignored 紫蓝、replayed 成功绿。 */
const statusColor = (v: string): 'warning' | 'processing' | 'geekblue' | 'success' | 'default' => {
  if (v === 'pending') return 'warning'
  if (v === 'claimed') return 'processing'
  if (v === 'ignored') return 'geekblue'
  if (v === 'replayed') return 'success'
  return 'default'
}

interface Filters {
  reason: string
  status: string
  deviceCode: string
  from: string
  to: string
}

const initialFilters: Filters = { reason: '', status: '', deviceCode: '', from: '', to: '' }

/** 隔离数据:勾选行与"按当前筛选"两种批量处置范围(认领/忽略/重放,禁止删除)。 */
export function QuarantinePage() {
  const queryClient = useQueryClient()
  const list = usePagedQuery<QuarantineRow, Filters>({
    queryKey: quarantineKeys.all,
    initialFilters,
    fetch: (q, signal) => etlApi.quarantine.list(q, signal),
  })
  const summary = useQuery({
    queryKey: quarantineKeys.summary(),
    queryFn: ({ signal }) => etlApi.quarantine.summary(signal),
  })
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null]>([null, null])
  const [selected, setSelected] = useState<QuarantineRow[]>([])
  const [ignoreDlg, setIgnoreDlg] = useState(false)
  const [replayDlg, setReplayDlg] = useState(false)

  const applyRange = () => {
    const [s, e] = range
    list.setDraft({
      from: s ? s.format('YYYY-MM-DD HH:mm:ss') : '',
      to: e ? e.format('YYYY-MM-DD HH:mm:ss') : '',
    })
  }

  // 处置范围:有勾选行优先按勾选;否则按当前筛选(from/to 缺省由服务端兜底近 30 天)
  const handleBody = useMemo(() => {
    if (selected.length > 0) {
      return { ids: selected.map((r) => ({ legacyTable: r.legacyTable, legacyId: r.legacyId })) }
    }
    return {
      reason: list.filters.reason || undefined,
      status: list.filters.status || undefined,
      from: list.filters.from || undefined,
      to: list.filters.to || undefined,
    }
  }, [selected, list.filters])

  const refresh = () => {
    setSelected([])
    void list.refetch()
    void queryClient.invalidateQueries({ queryKey: quarantineKeys.summary() })
  }

  const claim = useMutation({
    mutationFn: () => etlApi.quarantine.claim(handleBody),
    onSuccess: () => {
      toast.success('认领完成')
      refresh()
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  })
  const ignore = useMutation({
    mutationFn: (note: string) => etlApi.quarantine.ignore({ ...handleBody, note }),
    onSuccess: () => {
      toast.success('忽略完成')
      setIgnoreDlg(false)
      refresh()
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  })
  const replay = useMutation({
    mutationFn: () => etlApi.quarantine.replay(handleBody),
    onSuccess: () => {
      toast.success('重放完成')
      setReplayDlg(false)
      refresh()
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e))
      setReplayDlg(false)
    },
  })

  const columns: ColumnsType<QuarantineRow> = [
    {
      title: '设备编号',
      dataIndex: 'deviceCode',
      key: 'deviceCode',
      width: 130,
      render: (_, row) => row.deviceCode ?? '',
    },
    {
      title: '原因',
      dataIndex: 'reason',
      key: 'reason',
      width: 110,
      render: (_, row) => {
        const tone =
          row.reason === 'bad-value'
            ? 'error'
            : row.reason === 'unmapped-device'
              ? 'warning'
              : 'geekblue'
        return <Tag color={tone}>{reasonLabel(row.reason)}</Tag>
      },
    },
    {
      title: '读数时间',
      dataIndex: 'reportTime',
      key: 'reportTime',
      width: 170,
      render: (_, row) => formatDateTime(row.reportTime),
    },
    {
      title: '原始值',
      dataIndex: 'reportValue',
      key: 'reportValue',
      width: 100,
      render: (_, row) => row.reportValue ?? '',
    },
    { title: '来源表', dataIndex: 'legacyTable', key: 'legacyTable', width: 150 },
    { title: '来源 ID', dataIndex: 'legacyId', key: 'legacyId', width: 90, align: 'right' },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 90,
      render: (_, row) => <Tag color={statusColor(row.status)}>{statusLabel(row.status)}</Tag>,
    },
    {
      title: '认领人',
      dataIndex: 'claimedBy',
      key: 'claimedBy',
      width: 100,
      render: (_, row) => row.claimedBy ?? '',
    },
    {
      title: '处置备注',
      dataIndex: 'handleNote',
      key: 'handleNote',
      width: 140,
      render: (_, row) =>
        row.handleNote ? (
          <Tooltip title={row.handleNote}>
            <span
              style={{
                display: 'block',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {row.handleNote}
            </span>
          </Tooltip>
        ) : null,
    },
    {
      title: '隔离时间',
      dataIndex: 'batchAt',
      key: 'batchAt',
      width: 170,
      render: (_, row) => formatDateTime(row.batchAt),
    },
  ]

  return (
    <Flex vertical gap={16}>
      <Flex gap={8} align="center" wrap="wrap">
        <DatePicker
          showTime
          format="YYYY-MM-DD HH:mm:ss"
          size="small"
          style={{ width: 190 }}
          placeholder="开始时间"
          value={range[0]}
          onChange={(v) => setRange([v, range[1]])}
        />
        <DatePicker
          showTime
          format="YYYY-MM-DD HH:mm:ss"
          size="small"
          style={{ width: 190 }}
          placeholder="结束时间"
          value={range[1]}
          onChange={(v) => setRange([range[0], v])}
        />
        <Select
          size="small"
          style={{ width: 130 }}
          value={list.filters.reason}
          options={[{ value: '', label: '原因:全部' }, ...REASONS.map((r) => ({ ...r }))]}
          onChange={(v) => list.commit({ reason: v })}
        />
        <Select
          size="small"
          style={{ width: 120 }}
          value={list.filters.status}
          options={[{ value: '', label: '状态:全部' }, ...STATUSES.map((r) => ({ ...r }))]}
          onChange={(v) => list.commit({ status: v })}
        />
        <Input
          size="small"
          style={{ width: 140 }}
          placeholder="设备编号"
          value={list.draftFilters.deviceCode}
          onChange={(e) => list.setDraft({ deviceCode: e.target.value })}
          onPressEnter={() => {
            applyRange()
            list.commit()
          }}
        />
        <Button
          onClick={() => {
            applyRange()
            list.commit()
          }}
        >
          查询
        </Button>
        <Can permission={PERMS.quarantine.handle}>
          <Button disabled={claim.isPending} onClick={() => void claim.mutateAsync()}>
            认领
          </Button>
          <Button disabled={ignore.isPending} onClick={() => setIgnoreDlg(true)}>
            忽略
          </Button>
          <Button
            color="gold"
            variant="outlined"
            disabled={replay.isPending}
            onClick={() => setReplayDlg(true)}
          >
            重放
          </Button>
        </Can>
      </Flex>

      <Space size={[4, 4]} wrap>
        {(summary.data ?? []).map((s) => (
          <Tag key={`${s.reason}:${s.status}`} color={s.count > 0 ? 'warning' : 'default'}>
            {`${reasonLabel(s.reason)}·${statusLabel(s.status)}: ${s.count}`}
          </Tag>
        ))}
        {(summary.data ?? []).length === 0 && (
          <Typography.Text type="secondary">暂无隔离数据</Typography.Text>
        )}
      </Space>

      {selected.length > 0 && (
        <Alert
          type="info"
          title={`已勾选 ${selected.length} 行,处置将只作用于勾选行;清空勾选则按当前筛选批量处置`}
        />
      )}

      <Card size="small">
        <AppTable<QuarantineRow>
          // 行型无 id 字段:来源表+来源 ID 作自然键(复合键契约不可丢)
          rowKey={(r) => `${r.legacyTable}:${r.legacyId}`}
          rows={list.rows}
          columns={columns}
          loading={list.isPending}
          scroll={{ x: 1250 }}
          rowSelection={{
            selectedRowKeys: selected.map((r) => `${r.legacyTable}:${r.legacyId}`),
            onChange: (keys) => {
              const keySet = new Set(keys.map(String))
              setSelected(list.rows.filter((r) => keySet.has(`${r.legacyTable}:${r.legacyId}`)))
            },
          }}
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
      </Card>

      {ignoreDlg && (
        <IgnoreDialog
          saving={ignore.isPending}
          onSubmit={(note) => void ignore.mutateAsync(note)}
          onClose={() => setIgnoreDlg(false)}
        />
      )}
      {replayDlg && (
        <ConfirmDialog
          open
          title="重放"
          message='将把本人认领的「未映射设备」读数合并进传感器读数表(同键已存在会跳过,不重复插入)。继续?'
          confirmText="继续重放"
          confirmColor="warning"
          busy={replay.isPending}
          onClose={() => setReplayDlg(false)}
          onConfirm={() => void replay.mutateAsync()}
        />
      )}
    </Flex>
  )
}

/** 忽略弹窗:处置备注必填(空备注在提交口拦截)。 */
function IgnoreDialog({
  saving,
  onSubmit,
  onClose,
}: {
  saving: boolean
  onSubmit: (note: string) => void
  onClose: () => void
}) {
  const [note, setNote] = useState('')
  return (
    <Modal
      open
      title="忽略"
      width={380}
      onCancel={onClose}
      destroyOnHidden
      {...busyModalClose(saving)}
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button key="ok" type="primary" htmlType="submit" form="ignore-form" loading={saving}>
          确认忽略
        </Button>,
      ]}
    >
      <form
        id="ignore-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!note.trim()) {
            toast.warning('备注不能为空')
            return
          }
          onSubmit(note.trim())
        }}
      >
        <Flex vertical gap={16}>
          <div>
            <div style={{ marginBottom: 4 }}>
              <Typography.Text>处置备注(必填)</Typography.Text>
            </div>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              status={note !== '' && !note.trim() ? 'error' : ''}
              style={{ width: '100%' }}
            />
            {note !== '' && !note.trim() && (
              <div role="alert" style={{ marginTop: 2 }}>
                <Typography.Text type="danger">备注不能为空</Typography.Text>
              </div>
            )}
          </div>
        </Flex>
      </form>
    </Modal>
  )
}
