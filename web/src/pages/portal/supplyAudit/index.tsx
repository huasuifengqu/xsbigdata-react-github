import { PERMS } from '@/api/perms'

import {
  portalAdminApi,
  safeAttachmentHref,
  SUPPLY_CATEGORIES,
  type PortalAdminSupplyRow,
} from '@/api/portalAdmin'
import { Can } from '@/components/Can'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { ReviewDialog } from '@/components/ReviewDialog'

import { toast } from '@/stores/toast'
import { portalAdminKeys } from '@shared/api/queries'
import { SUPPLY_STATUS_META } from '@shared/domain/portal'
import { formatDateTime } from '@shared/utils/format'
import { supplyRowActions } from '@shared/vm/portal'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Flex, Image, Modal, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'

const fields = [{ name: 'keyword', label: '关键词', control: 'text' }] as const

/** 供需信息审核:详情弹窗(纯文本 + 图片预览)+ 审核弹窗。 */
export function PortalSupplyAuditPage() {
  const queryClient = useQueryClient()
  const [detail, setDetail] = useState<PortalAdminSupplyRow | null>(null)
  const [reviewRow, setReviewRow] = useState<PortalAdminSupplyRow | null>(null)

  const review = useMutation({
    mutationFn: ({
      row,
      approve,
      reason,
    }: {
      row: PortalAdminSupplyRow
      approve: boolean
      reason?: string | undefined
    }) => portalAdminApi.supply.review(row.id, { approve, reason }),
    onSuccess: () => {
      toast.success('已审核')
      setReviewRow(null)
      void queryClient.invalidateQueries({ queryKey: portalAdminKeys.supply() })
    },
  })

  const columns: ColumnsType<PortalAdminSupplyRow> = [
    { title: '标题', dataIndex: 'title', key: 'title', width: 180 },
    {
      title: '分类',
      dataIndex: 'category',
      key: 'category',
      width: 90,
      render: (_, row) => SUPPLY_CATEGORIES[row.category] ?? row.category,
    },
    { title: '发布者', dataIndex: 'loginName', key: 'loginName', width: 120 },
    { title: '联系电话', dataIndex: 'contactPhone', key: 'contactPhone', width: 130 },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 90,
      render: (_, row) => {
        // 状态徽标文案/色板单点在 @shared/domain/portal(R5-3 双端同源,状态词随字典
        // 统一为「待审核/未通过/已撤回」口径;'info' 折返 default 与本页原渲染一致)
        const meta = SUPPLY_STATUS_META[row.status]
        return (
          <Tag color={meta && meta.color !== 'info' ? meta.color : 'default'}>
            {meta?.label ?? row.status}
          </Tag>
        )
      },
    },
    {
      title: '发布时间',
      dataIndex: 'createTime',
      key: 'createTime',
      width: 160,
      render: (_, row) => formatDateTime(row.createTime),
    },
  ]

  return (
    <>
      <CrudListPage<PortalAdminSupplyRow>
        queryKey={portalAdminKeys.supply()}
        entityLabel="供需信息"
        filters={[
          {
            name: 'status',
            label: '状态',
            options: [
              { value: 'PendingReview', label: '待审核' },
              { value: 'Published', label: '已发布' },
              { value: 'Rejected', label: '未通过' },
              { value: 'Withdrawn', label: '已撤回' },
            ],
          },
        ]}
        initialFilters={{ status: 'PendingReview' }}
        initialPageSize={15}
        api={{ list: portalAdminApi.supply.list }}
        columns={columns}
        fields={fields}
        perms={{}}
        deleteLabel={() => ''}
        actionWidth={140}
        toForm={() => ({})}
        toBody={(v) => v}
        extraActions={(row) => (
          <Flex gap={4}>
            <Button size="small" variant="text" onClick={() => setDetail(row)}>
              查看
            </Button>
            {/* 行动作可见性走 vm 判据(R5-3):canReview 全状态为真(服务端审核无状态前置),
                与权限门是"与"关系,权限归 Can 组件 */}
            {supplyRowActions(row.status).canReview && (
              <Can permission={PERMS.portalSupply.audit}>
                <Button size="small" variant="text" onClick={() => setReviewRow(row)}>
                  审核
                </Button>
              </Can>
            )}
          </Flex>
        )}
      />

      {detail && <SupplyDetailDialog row={detail} onClose={() => setDetail(null)} />}

      {reviewRow && (
        <ReviewDialog
          title="审核供需信息"
          subject={reviewRow.title}
          rejectLabel="拒绝"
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

/** 详情弹窗:content 纯文本按行展示;images 逗号分隔(直出前过协议白名单),点击放大(antd Image 内置预览)。 */
function SupplyDetailDialog({ row, onClose }: { row: PortalAdminSupplyRow; onClose: () => void }) {
  const images = (row.images ?? '')
    .split(',')
    .map((s) => safeAttachmentHref(s.trim()))
    .filter((s): s is string => !!s)
  return (
    <Modal
      open
      title={row.title}
      width={640}
      onCancel={onClose}
      destroyOnHidden
      footer={[
        <Button key="close" onClick={onClose}>
          关闭
        </Button>,
      ]}
    >
      <Flex vertical gap={16}>
        <div style={{ whiteSpace: 'pre-line' }}>{row.content}</div>
        {images.length > 0 && (
          <Flex gap={8} wrap="wrap">
            {images.map((src) => (
              <Image
                key={src}
                src={src}
                width={120}
                height={90}
                style={{ objectFit: 'cover' }}
                alt="供需图片"
              />
            ))}
          </Flex>
        )}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          联系电话:{row.contactPhone}
        </Typography.Text>
      </Flex>
    </Modal>
  )
}
