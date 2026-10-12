import { AUDIT_EVENT_TYPES, adminApi, type AuditRow } from '@/api/admin'
import { PagedTable } from '@/components/PagedTable'
import { SearchOutlined } from '@ant-design/icons'
import { apiErrorMessage } from '@shared/api/http'
import { auditLogKeys } from '@shared/api/queries'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { formatDateTime } from '@shared/utils/format'
import { Alert, Button, DatePicker, Flex, Input, Select } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { Dayjs } from 'dayjs'
import { useState } from 'react'

interface AuditFilters {
  eventType: string
  keyword: string
  /** ISO yyyy-MM-DDTHH:mm:ss;空串 = 不限。 */
  start: string
  end: string
}

const initialFilters: AuditFilters = { eventType: '', keyword: '', start: '', end: '' }

/** 审计日志:只读列表 + 事件类型/时间范围/关键词筛选(后端缺省近 30 天、万行深分页上限)。 */
export function AuditListPage() {
  const list = usePagedQuery<AuditRow, AuditFilters>({
    queryKey: auditLogKeys.all,
    initialFilters,
    initialPageSize: 20,
    fetch: (q, signal) => adminApi.auditLogs.list(q, signal),
  })
  // 时间为草稿态,change 不自动查询,点"查询"才提交
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null]>([null, null])

  const applyRange = () => {
    const [s, e] = range
    list.setDraft({
      start: s ? s.format('YYYY-MM-DDTHH:mm:ss') : '',
      end: e ? e.format('YYYY-MM-DDTHH:mm:ss') : '',
    })
  }

  const columns: ColumnsType<AuditRow> = [
    { title: '操作人', dataIndex: 'operatorName', key: 'operatorName', width: 130 },
    { title: '事件类型', dataIndex: 'eventType', key: 'eventType', width: 110 },
    { title: '内容', dataIndex: 'content', key: 'content' },
    {
      title: '来源IP',
      dataIndex: 'clientIp',
      key: 'clientIp',
      width: 150,
      render: (_, row) => row.clientIp ?? '—',
    },
    {
      title: '时间',
      dataIndex: 'createTime',
      key: 'createTime',
      width: 190,
      render: (_, row) => formatDateTime(row.createTime),
    },
  ]

  return (
    <Flex vertical gap={16}>
      <Flex align="center" gap={8} wrap="wrap">
        <Select
          size="small"
          style={{ width: 160 }}
          value={list.draftFilters.eventType}
          options={[
            { value: '', label: '事件类型:全部' },
            ...AUDIT_EVENT_TYPES.map((t) => ({ value: t, label: t })),
          ]}
          onChange={(v) => list.commit({ eventType: v })}
        />
        <DatePicker
          size="small"
          showTime
          format="YYYY-MM-DD HH:mm:ss"
          placeholder="开始时间"
          style={{ width: 210 }}
          value={range[0]}
          onChange={(v) => setRange([v, range[1]])}
        />
        <DatePicker
          size="small"
          showTime
          format="YYYY-MM-DD HH:mm:ss"
          placeholder="结束时间"
          style={{ width: 210 }}
          value={range[1]}
          onChange={(v) => setRange([range[0], v])}
        />
        <Input
          size="small"
          style={{ width: 190 }}
          placeholder="操作人/内容"
          prefix={<SearchOutlined />}
          value={list.draftFilters.keyword}
          onChange={(e) => list.setDraft({ keyword: e.target.value })}
          onPressEnter={() => {
            applyRange()
            list.commit()
          }}
          allowClear
        />
        <Button
          onClick={() => {
            applyRange()
            list.commit()
          }}
        >
          查询
        </Button>
      </Flex>

      {list.isError ? (
        // 加载错误臂文案统一经 apiErrorMessage 收口(与 CrudListPage 加载错误臂同口径):
        // ApiError 透传服务端中文,其余异常落兜底,不直出 error.message 防技术细节泄漏
        <Alert type="error" title={apiErrorMessage(list.error, '审计日志加载失败')} />
      ) : (
        <PagedTable<AuditRow>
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
      )}
    </Flex>
  )
}
