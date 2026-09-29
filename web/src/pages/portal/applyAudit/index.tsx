import { PERMS } from '@/api/perms'

import { portalAdminApi, safeAttachmentHref, type PortalApplyRow } from '@/api/portalAdmin'

import { Can } from '@/components/Can'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { ReviewDialog } from '@/components/ReviewDialog'

import { toast } from '@/stores/toast'

import { portalAdminKeys } from '@shared/api/queries'

import { formatDateTime } from '@shared/utils/format'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { Button, Flex, Modal, Tag, Typography } from 'antd'

import type { ColumnsType } from 'antd/es/table'

import { useState } from 'react'

const STATUS_META: Record<
  string,
  { label: string; color: 'warning' | 'success' | 'error' | 'default' }
> = {
  Pending: { label: '审核中', color: 'warning' },
  Approved: { label: '已通过', color: 'success' },
  Withdrawn: { label: '已撤回', color: 'default' },
  Rejected: { label: '已驳回', color: 'error' },
}

const fields = [{ name: 'keyword', label: '关键词', control: 'text' }] as const

/** 项目申报审核:详情与审核一体(附件链接防伪协议过滤;拒绝必填原因)。 */
export function PortalApplyAuditPage() {
  const queryClient = useQueryClient()
  const [detailRow, setDetailRow] = useState<PortalApplyRow | null>(null)
  const [reviewRow, setReviewRow] = useState<PortalApplyRow | null>(null)

  const review = useMutation({
    mutationFn: ({
      row,
      approve,
      reason,
    }: {
      row: PortalApplyRow
      approve: boolean
      reason?: string | undefined
    }) => portalAdminApi.applies.review(row.id, { approve, reason }),
    onSuccess: () => {
      toast.success('已审核')
      setReviewRow(null)
      setDetailRow(null)
      void queryClient.invalidateQueries({ queryKey: portalAdminKeys.applies() })
    },
  })

  const columns: ColumnsType<PortalApplyRow> = [
    { title: '申报标题', dataIndex: 'title', key: 'title', width: 180 },
    { title: '申报项目', dataIndex: 'publicityTitle', key: 'publicityTitle', width: 160 },
    {
      title: '申报人',
      dataIndex: 'applicant',
      key: 'applicant',
      width: 120,
      render: (_, row) => row.customerName ?? row.loginName,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 90,
      render: (_, row) => {
        const meta = STATUS_META[row.status]
        return <Tag color={meta?.color ?? 'default'}>{meta?.label ?? row.status}</Tag>
      },
    },
    {
      title: '申报时间',
      dataIndex: 'createTime',
      key: 'createTime',
      width: 160,
      render: (_, row) => formatDateTime(row.createTime),
    },
  ]

  return (
    <>
      <CrudListPage<PortalApplyRow>
        queryKey={portalAdminKeys.applies()}
        entityLabel="项目申报"
        filters={[
          {
            name: 'status',
            label: '状态',
            options: [
              { value: 'Pending', label: '审核中' },
              { value: 'Approved', label: '已通过' },
              { value: 'Rejected', label: '已驳回' },
              { value: 'Withdrawn', label: '已撤回' },
            ],
          },
        ]}
        initialFilters={{ status: 'Pending' }}
        initialPageSize={15}
        api={{ list: portalAdminApi.applies.list }}
        columns={columns}
        fields={fields}
        perms={{}}
        deleteLabel={() => ''}
        actionWidth={140}
        toForm={() => ({})}
        toBody={(v) => v}
        extraActions={(row) => (
          <Flex gap={4}>
            <Button size="small" variant="text" onClick={() => setDetailRow(row)}>
              详情
            </Button>
            <Can permission={PERMS.portalApply.audit}>
              <Button size="small" variant="text" onClick={() => setReviewRow(row)}>
                审核
              </Button>
            </Can>
          </Flex>
        )}
      />

      {detailRow && (
        <ApplyDetailDialog
          row={detailRow}
          canReview
          saving={review.isPending}
          onReview={async (approve, reason) => {
            await review.mutateAsync({ row: detailRow, approve, reason })
          }}
          onClose={() => setDetailRow(null)}
        />
      )}

      {reviewRow && (
        <ReviewDialog
          title="项目申报审核"
          subject={reviewRow.title}
          rejectLabel="驳回"
          initialApprove={reviewRow.status !== 'Rejected'}
          saving={review.isPending}
          error={review.error}
          onSubmit={async (approve, reason) => {
            await review.mutateAsync({ row: reviewRow, approve, reason })
          }}
          onClose={() => setReviewRow(null)}
        />
      )}
    </>
  )
}

/** 详情弹窗(只读):digest + 附件链接列表(非法协议降级纯文本)。 */
function ApplyDetailDialog({
  row,
  onClose,
}: {
  row: PortalApplyRow
  canReview?: boolean
  saving?: boolean
  onReview?: (approve: boolean, reason: string | undefined) => Promise<void>
  onClose: () => void
}) {
  const attachments = (row.attachments ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return (
    <Modal
      open
      title="申报详情"
      width={560}
      onCancel={onClose}
      destroyOnHidden
      footer={[
        <Button key="close" onClick={onClose}>
          关闭
        </Button>,
      ]}
    >
      <Flex vertical gap={12}>
        <DetailRow label="申报标题" value={row.title} />
        <DetailRow label="申报项目" value={row.publicityTitle} />
        <DetailRow label="申报说明" value={row.digest ?? '—'} />
        <DetailRow label="状态" value={STATUS_META[row.status]?.label ?? row.status} />
        <DetailRow label="驳回原因" value={row.rejectReason ?? '—'} />
        <div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            附件
          </Typography.Text>
          {attachments.length === 0 ? (
            <div>—</div>
          ) : (
            <Flex vertical gap={4}>
              {attachments.map((raw) => {
                const href = safeAttachmentHref(raw)
                return href ? (
                  <div key={raw} style={{ fontSize: 13, wordBreak: 'break-all' }}>
                    <a href={href} target="_blank" rel="noopener noreferrer">
                      {raw.split('/').pop()}
                    </a>
                  </div>
                ) : (
                  <Typography.Text key={raw} type="secondary" disabled>
                    {raw}(链接不安全,已禁用)
                  </Typography.Text>
                )
              })}
            </Flex>
          )}
        </div>
      </Flex>
    </Modal>
  )
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <Flex gap={8}>
      <Typography.Text type="secondary" style={{ width: 72, flexShrink: 0 }}>
        {label}
      </Typography.Text>
      <div style={{ whiteSpace: 'pre-line' }}>{value}</div>
    </Flex>
  )
}
