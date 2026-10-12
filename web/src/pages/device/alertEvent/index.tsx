import { devicesApi, type AlertEventRow } from '@/api/devices'
import { PERMS } from '@/api/perms'
import { onAlertPush, startAlertHub } from '@/api/signalr'
import { Can } from '@/components/Can'
import { PagedTable } from '@/components/PagedTable'
import { toast } from '@/stores/toast'
import { apiErrorMessage } from '@shared/api/http'
import { alertEventKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { formatDateTime } from '@shared/utils/format'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, DatePicker, Flex, Select, Tooltip } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { Dayjs } from 'dayjs'
import { useEffect, useRef, useState } from 'react'

interface AlertFilters {
  targetType: string
  targetId: string
  notifyState: string
  isRead: string
  from: string
  to: string
}

const initialFilters: AlertFilters = {
  targetType: '',
  targetId: '',
  notifyState: '',
  isRead: '',
  from: '',
  to: '',
}

const TARGET_TYPES = [
  { value: 'Sensor', label: '传感器' },
  { value: 'Sync', label: '同步管道' },
]
const NOTIFY_STATES = [
  { value: 'Pending', label: '待通知' },
  { value: 'Sent', label: '已通知' },
  { value: 'Failed', label: '失败' },
  { value: 'Skipped', label: '未配置' },
]
const ALERT_TYPES: Record<string, { label: string; color: 'error' | 'warning' | 'info' }> = {
  OverUpper: { label: '超上限', color: 'error' },
  BelowLower: { label: '超下限', color: 'warning' },
  Offline: { label: '离线', color: 'info' },
  Fault: { label: '故障', color: 'info' },
}

/** 告警记录:多维筛选 + 标记已读/全部已读/手动评估 + SignalR 推送(命中当前筛选则 500ms 防抖重拉)。 */
export function AlertEventPage() {
  const queryClient = useQueryClient()
  const list = usePagedQuery<AlertEventRow, AlertFilters>({
    queryKey: alertEventKeys.all,
    initialFilters,
    fetch: (q, signal) => devicesApi.alerts.list(q, signal),
  })
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null]>([null, null])
  const [markAllDlg, setMarkAllDlg] = useState(false)
  const [evaluateDlg, setEvaluateDlg] = useState(false)

  const applyRange = () => {
    const [s, e] = range
    list.setDraft({
      from: s ? s.format('YYYY-MM-DD HH:mm:ss') : '',
      to: e ? e.format('YYYY-MM-DD HH:mm:ss') : '',
    })
  }

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: alertEventKeys.all })

  const markRead = useMutation({
    mutationFn: (id: number) => devicesApi.alerts.markRead([id]),
    onSuccess: () => {
      toast.success('已读')
      invalidate()
    },
    // 行内操作无弹窗承接,失败以 toast 反馈(与 evaluate 错误臂同范式)
    onError: (e) => toast.error(apiErrorMessage(e)),
  })
  const markAll = useMutation({
    mutationFn: () => devicesApi.alerts.markAllRead(),
    onSuccess: (affected) => {
      toast.success(`已读 ${affected ?? 0} 条`)
      setMarkAllDlg(false)
      invalidate()
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e))
      setMarkAllDlg(false)
    },
  })
  const evaluate = useMutation({
    mutationFn: () => devicesApi.alerts.evaluate(),
    onSuccess: (count) => {
      toast.success(`评估完成,新增 ${count ?? 0} 条告警`)
      setEvaluateDlg(false)
      invalidate()
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e))
      setEvaluateDlg(false)
    },
  })

  // SignalR:命中当前时间范围与目标类型的推送 → 防抖重拉(取库内通知终态)。
  // 订阅随筛选变化重挂(闭包读最新 filters);连接由模块级单例管理,此处不 stop
  const reloadTimer = useRef<number | null>(null)
  const { filters, refetch } = list
  useEffect(() => {
    void startAlertHub().catch(() => {})
    const off = onAlertPush(({ event }) => {
      const { from, to, targetType } = filters
      const occurred = new Date(event.occurredAt).getTime()
      if (from && occurred < new Date(from).getTime()) return
      if (to && occurred > new Date(to).getTime()) return
      if (targetType && event.targetType !== targetType) return
      if (reloadTimer.current) window.clearTimeout(reloadTimer.current)
      reloadTimer.current = window.setTimeout(() => refetch(), 500)
    })
    return () => {
      off()
      if (reloadTimer.current) window.clearTimeout(reloadTimer.current)
    }
  }, [filters, refetch])

  const columns: ColumnsType<AlertEventRow> = [
    {
      title: '状态',
      dataIndex: 'isRead',
      key: 'isRead',
      width: 70,
      render: (_, row) => (
        <Tooltip title={row.readAt ? `已读:${formatDateTime(row.readAt)}` : '未读'}>
          <span>{row.isRead ? '已读' : '未读'}</span>
        </Tooltip>
      ),
    },
    {
      title: '时间',
      dataIndex: 'occurredAt',
      key: 'occurredAt',
      width: 170,
      render: (_, row) => formatDateTime(row.occurredAt),
    },
    { title: '设备', dataIndex: 'targetName', key: 'targetName', width: 150 },
    {
      title: '告警类型',
      dataIndex: 'alertType',
      key: 'alertType',
      width: 100,
      render: (_, row) => ALERT_TYPES[row.alertType]?.label ?? row.alertType,
    },
    {
      title: '读数/阈值',
      dataIndex: 'value',
      key: 'value',
      width: 150,
      render: (_, row) => (row.value != null ? `${row.value} (阈值 ${row.threshold ?? '-'})` : ''),
    },
    { title: '通知内容', dataIndex: 'content', key: 'content', width: 220 },
    {
      title: '通知',
      dataIndex: 'notifyState',
      key: 'notifyState',
      width: 100,
      render: (_, row) => (
        <Tooltip title={row.notifyError ?? ''}>
          <span>
            {NOTIFY_STATES.find((s) => s.value === row.notifyState)?.label ?? row.notifyState}
          </span>
        </Tooltip>
      ),
    },
    {
      title: '通知时间',
      dataIndex: 'notifiedAt',
      key: 'notifiedAt',
      width: 170,
      render: (_, row) => formatDateTime(row.notifiedAt),
    },
    {
      title: '操作',
      key: 'actions',
      width: 100,
      render: (_, row) =>
        !row.isRead ? (
          <Button
            size="small"
            disabled={markRead.isPending}
            // mutate(非 mutateAsync):失败交由 onError 的 toast,不产生逃逸 rejection
            onClick={() => markRead.mutate(row.id)}
          >
            标记已读
          </Button>
        ) : null,
    },
  ]

  return (
    <Flex vertical gap={16}>
      <Flex align="center" gap={8} wrap="wrap">
        <DatePicker
          showTime
          format="YYYY-MM-DD HH:mm:ss"
          placeholder="开始时间"
          style={{ width: 190 }}
          value={range[0]}
          onChange={(v) => setRange([v, range[1]])}
        />
        <DatePicker
          showTime
          format="YYYY-MM-DD HH:mm:ss"
          placeholder="结束时间"
          style={{ width: 190 }}
          value={range[1]}
          onChange={(v) => setRange([range[0], v])}
        />
        <Select
          size="small"
          style={{ width: 130 }}
          value={list.draftFilters.targetType}
          options={[{ value: '', label: '目标类型:全部' }, ...TARGET_TYPES]}
          onChange={(v) => list.commit({ targetType: v, targetId: '' })}
        />
        <Select
          size="small"
          style={{ width: 130 }}
          value={list.draftFilters.notifyState}
          options={[{ value: '', label: '通知状态:全部' }, ...NOTIFY_STATES]}
          onChange={(v) => list.commit({ notifyState: v })}
        />
        <Select
          size="small"
          style={{ width: 110 }}
          value={list.draftFilters.isRead}
          options={[
            { value: '', label: '已读:全部' },
            { value: 'false', label: '未读' },
            { value: 'true', label: '已读' },
          ]}
          onChange={(v) => list.commit({ isRead: v })}
        />
        <Button
          onClick={() => {
            applyRange()
            list.commit()
          }}
        >
          查询
        </Button>
        <Button onClick={() => setMarkAllDlg(true)}>全部已读</Button>
        <Can permission={PERMS.alertEvent.evaluate}>
          <Button style={{ marginInlineStart: 'auto' }} onClick={() => setEvaluateDlg(true)}>
            手动评估
          </Button>
        </Can>
      </Flex>

      <PagedTable<AlertEventRow>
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

      {markAllDlg && (
        <ConfirmDialog
          open
          title="全部已读"
          message="将当前全部未读告警标记为已读?"
          confirmText="确定"
          confirmColor="warning"
          busy={markAll.isPending}
          onClose={() => setMarkAllDlg(false)}
          onConfirm={() => markAll.mutate()}
        />
      )}
      {evaluateDlg && (
        <ConfirmDialog
          open
          title="手动评估"
          message="立即执行一轮阈值告警评估?"
          confirmText="确定"
          confirmColor="info"
          busy={evaluate.isPending}
          onClose={() => setEvaluateDlg(false)}
          // mutate(非 mutateAsync):失败已由 onError 处理,不产生逃逸 rejection
          onConfirm={() => evaluate.mutate()}
        />
      )}
    </Flex>
  )
}
