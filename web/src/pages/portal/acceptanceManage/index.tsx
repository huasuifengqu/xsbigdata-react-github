import { PERMS } from '@/api/perms'
import { portalAdminApi, type PortalAcceptanceRow } from '@/api/portalAdmin'
import { Can } from '@/components/Can'
import { PagedTable } from '@/components/PagedTable'
import { toast } from '@/stores/toast'
import { PlusOutlined } from '@ant-design/icons'
import { apiErrorMessage } from '@shared/api/http'
import { portalAdminKeys } from '@shared/api/queries'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { formatDateTime } from '@shared/utils/format'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Flex, Input, Modal, Radio, Select, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'

/** 项目验收录入:只读列表 + 录入弹窗(仅审核通过的申报可录,一申报一条)。 */
export function PortalAcceptancePage() {
  const queryClient = useQueryClient()
  const list = usePagedQuery<PortalAcceptanceRow, Record<string, never>>({
    queryKey: portalAdminKeys.acceptances(),
    initialFilters: {},
    initialPageSize: 15,
    fetch: (q, signal) => portalAdminApi.acceptances.list(q, signal),
  })
  const [dlg, setDlg] = useState(false)

  const columns: ColumnsType<PortalAcceptanceRow> = [
    { title: '申报标题', dataIndex: 'applyTitle', key: 'applyTitle', width: 200 },
    { title: '申报人', dataIndex: 'loginName', key: 'loginName', width: 120 },
    {
      title: '结论',
      dataIndex: 'passed',
      key: 'passed',
      width: 110,
      render: (_, row) =>
        row.passed ? <Tag color="success">验收通过</Tag> : <Tag color="error">验收不通过</Tag>,
    },
    { title: '验收说明', dataIndex: 'digest', key: 'digest', width: 200 },
    {
      title: '录入时间',
      dataIndex: 'createTime',
      key: 'createTime',
      width: 160,
      render: (_, row) => formatDateTime(row.createTime),
    },
  ]

  return (
    <Flex vertical gap={16}>
      <Flex>
        <Can permission={PERMS.portalAcceptance.manage}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ marginInlineStart: 'auto' }}
            onClick={() => setDlg(true)}
          >
            录入验收
          </Button>
        </Can>
      </Flex>

      <PagedTable<PortalAcceptanceRow>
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

      {dlg && (
        <AcceptanceDialog
          onClose={() => setDlg(false)}
          onSaved={() =>
            void queryClient.invalidateQueries({ queryKey: portalAdminKeys.acceptances() })
          }
        />
      )}
    </Flex>
  )
}

/** 录入弹窗外件:候选申报单在弹窗打开时拉取(仅 Approved),就绪挂表单;保存 mutation 由外件持有。 */
function AcceptanceDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const applies = useQuery({
    queryKey: portalAdminKeys.applyApprovedOptions(),
    queryFn: ({ signal }) =>
      portalAdminApi.applies.list({ page: 1, pageSize: 50, status: 'Approved' }, signal),
  })
  const save = useMutation({
    mutationFn: (v: { applyId: number; digest: string; passed: boolean }) =>
      portalAdminApi.acceptances.create({
        applyId: v.applyId,
        digest: v.digest.trim(),
        passed: v.passed,
      }),
    onSuccess: () => {
      toast.success('验收已录入')
      onSaved()
      onClose()
    },
  })
  return (
    <Modal
      open
      title="录入验收"
      width={520}
      onCancel={onClose}
      destroyOnHidden
      footer={
        applies.isError
          ? null
          : [
              <Button key="cancel" onClick={onClose}>
                取消
              </Button>,
              <Button
                key="ok"
                type="primary"
                htmlType="submit"
                form="acceptance-form"
                loading={save.isPending}
              >
                保存
              </Button>,
            ]
      }
    >
      {applies.isError ? (
        <Alert type="error" title="申报单加载失败" />
      ) : (
        <AcceptanceForm
          key={applies.data ? 'ready' : 'loading'}
          options={(applies.data?.items ?? []).map((a) => ({
            id: a.id,
            title: a.title,
            who: a.customerName ?? a.loginName,
          }))}
          error={save.error}
          onSubmit={(v) => void save.mutateAsync(v)}
        />
      )}
    </Modal>
  )
}

/** 表单内件:useState 初始值即回显,提交前校验申报单必选、验收说明必填。 */
function AcceptanceForm({
  options,
  error,
  onSubmit,
}: {
  options: { id: number; title: string; who: string }[]
  error?: unknown
  onSubmit: (v: { applyId: number; digest: string; passed: boolean }) => void
}) {
  const [applyId, setApplyId] = useState<number | null>(null)
  const [passed, setPassed] = useState(true)
  const [digest, setDigest] = useState('')
  const [applyError, setApplyError] = useState(false)

  return (
    <form
      id="acceptance-form"
      onSubmit={(e) => {
        e.preventDefault()
        // 验收说明必填已交原生约束(required);申报单是 antd Select(非原生控件),
        // 原生约束接管不了,必选校验仍在提交口(applyError 视觉态继续服务该分支)
        if (!applyId) {
          setApplyError(true)
          return
        }
        onSubmit({ applyId, digest, passed })
      }}
    >
      <Flex vertical gap={16}>
        <div>
          <div style={{ marginBottom: 4 }}>
            <Typography.Text>申报单</Typography.Text>
          </div>
          <Select
            style={{ width: '100%' }}
            showSearch
            optionFilterProp="label"
            placeholder="搜索申报标题/申报人"
            status={applyError ? 'error' : ''}
            value={applyId}
            options={options.map((o) => ({ value: o.id, label: `#${o.id} ${o.title}(${o.who})` }))}
            onChange={(v) => {
              setApplyId(v)
              setApplyError(false)
            }}
          />
          {applyError && (
            <div role="alert" style={{ marginTop: 2 }}>
              <Typography.Text type="danger">请选择申报单</Typography.Text>
            </div>
          )}
        </div>
        <Radio.Group
          value={passed ? 'yes' : 'no'}
          onChange={(e) => setPassed(e.target.value === 'yes')}
          options={[
            { value: 'yes', label: '验收通过' },
            { value: 'no', label: '验收不通过' },
          ]}
        />
        <div>
          <div style={{ marginBottom: 4 }}>
            <Typography.Text>验收说明</Typography.Text>
          </div>
          <Input.TextArea
            rows={4}
            maxLength={2000}
            value={digest}
            onChange={(e) => setDigest(e.target.value)}
            required
            style={{ width: '100%' }}
          />
        </div>
        {error != null && <Alert type="error" title={apiErrorMessage(error)} />}
      </Flex>
    </form>
  )
}
