import { PERMS } from '@/api/perms'

import { portalAdminApi, type PortalAdminUserRow } from '@/api/portalAdmin'

import { Can } from '@/components/Can'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { ReviewDialog } from '@/components/ReviewDialog'

import { toast } from '@/stores/toast'

import { portalAdminKeys } from '@shared/api/queries'

import { formatDateTime } from '@shared/utils/format'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { Button, Checkbox, Tag } from 'antd'

import type { ColumnsType } from 'antd/es/table'

import { useState } from 'react'

const LEVELS: Record<string, string> = { Enterprise: '企业', Personal: '个人', Expert: '专家' }
const STATUS_META: Record<string, { label: string; color: 'warning' | 'success' | 'error' }> = {
  Pending: { label: '待审核', color: 'warning' },
  Approved: { label: '已通过', color: 'success' },
  Rejected: { label: '未通过', color: 'error' },
}

const fields = [{ name: 'keyword', label: '关键词', control: 'text' }] as const

/** 门户账号审核:Pending 置顶(服务端排序),审核弹窗拒绝必填原因。
 * 专家授予(2026-09-28 A1):专家是可读全站咨询线程的特权身份,唯一授予口在审核动作,
 * 通过时可勾选同时授予(注册侧已封死自选)。 */
export function PortalUserAuditPage() {
  const queryClient = useQueryClient()
  const [reviewRow, setReviewRow] = useState<PortalAdminUserRow | null>(null)
  const [grantExpert, setGrantExpert] = useState(false)

  const review = useMutation({
    mutationFn: ({
      row,
      approve,
      reason,
      grantExpert,
    }: {
      row: PortalAdminUserRow
      approve: boolean
      reason?: string | undefined
      grantExpert: boolean
    }) => portalAdminApi.users.review(row.id, { approve, reason, grantExpert }),
    onSuccess: () => {
      toast.success('已审核')
      setReviewRow(null)
      void queryClient.invalidateQueries({ queryKey: portalAdminKeys.users() })
    },
  })

  const columns: ColumnsType<PortalAdminUserRow> = [
    { title: '登录名', dataIndex: 'loginName', key: 'loginName', width: 120 },
    {
      title: '姓名',
      dataIndex: 'customerName',
      key: 'customerName',
      width: 110,
      render: (_, row) => row.customerName ?? '',
    },
    { title: '手机号', dataIndex: 'mobilePhone', key: 'mobilePhone', width: 130 },
    {
      title: '类型',
      dataIndex: 'level',
      key: 'level',
      width: 80,
      render: (_, row) => LEVELS[row.level] ?? row.level,
    },
    {
      title: '公司',
      dataIndex: 'companyName',
      key: 'companyName',
      width: 140,
      render: (_, row) => row.companyName ?? '',
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 90,
      render: (_, row) => {
        const meta = STATUS_META[row.status]
        return meta ? <Tag color={meta.color}>{meta.label}</Tag> : <Tag>{row.status}</Tag>
      },
    },
    {
      title: '注册时间',
      dataIndex: 'createTime',
      key: 'createTime',
      width: 160,
      render: (_, row) => formatDateTime(row.createTime),
    },
  ]

  return (
    <>
      <CrudListPage<PortalAdminUserRow>
        queryKey={portalAdminKeys.users()}
        entityLabel="门户账号"
        keywordPlaceholder="登录名/姓名/公司名"
        filters={[
          {
            name: 'status',
            label: '状态',
            options: [
              { value: 'Pending', label: '待审核' },
              { value: 'Approved', label: '已通过' },
              { value: 'Rejected', label: '未通过' },
            ],
          },
        ]}
        initialPageSize={15}
        api={{ list: portalAdminApi.users.list }}
        columns={columns}
        fields={fields}
        perms={{}}
        deleteLabel={() => ''}
        actionWidth={100}
        toForm={() => ({})}
        toBody={(v) => v}
        extraActions={(row) => (
          <Can permission={PERMS.portalUser.audit}>
            <Button
              size="small"
              variant="text"
              onClick={() => {
                setGrantExpert(false)
                setReviewRow(row)
              }}
            >
              审核
            </Button>
          </Can>
        )}
      />
      {reviewRow && (
        <ReviewDialog
          title="审核门户账号"
          subject={`${reviewRow.customerName ?? reviewRow.loginName}(${reviewRow.loginName})`}
          rejectLabel="拒绝"
          initialApprove={reviewRow.status !== 'Rejected'}
          saving={review.isPending}
          error={review.error}
          extra={
            reviewRow.level !== 'Expert' && (
              <Checkbox checked={grantExpert} onChange={(e) => setGrantExpert(e.target.checked)}>
                同时授予专家身份(可回复全站咨询;授予后可经再次审核管理)
              </Checkbox>
            )
          }
          onSubmit={async (approve, reason) => {
            await review.mutateAsync({ row: reviewRow, approve, reason, grantExpert })
          }}
          onClose={() => setReviewRow(null)}
        />
      )}
    </>
  )
}
