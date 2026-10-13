import { PERMS } from '@/api/perms'
import { portalAdminApi, type PortalPublicityRow } from '@/api/portalAdmin'
import { Can } from '@/components/Can'
import { PagedTable } from '@/components/PagedTable'
import { toast } from '@/stores/toast'
import { PlusOutlined } from '@ant-design/icons'
import { apiErrorMessage } from '@shared/api/http'
import { portalAdminKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { formatDateTime } from '@shared/utils/format'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, DatePicker, Flex, Input, Modal, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useState } from 'react'

/** 服务端 contentHtml → 纯文本(编辑回显;<br>→换行、</p>→空行;DOMParser 剥标签并
 * 解码 HTML 实体,script/style 内容整块剔除,不再漏成正文)。 */
function htmlToPlainText(html: string): string {
  // 先保留换行语义,再交给 DOMParser 剥标签并解码实体
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
  const doc = new DOMParser().parseFromString(withBreaks, 'text/html')
  doc.querySelectorAll('script, style').forEach((n) => n.remove())
  return (doc.body.textContent ?? '').trim()
}

/** 项目公示管理:发布/编辑 + 申报期结束/恢复(toggle 原子取反)。 */
export function PortalPublicityPage() {
  const queryClient = useQueryClient()
  const list = usePagedQuery<PortalPublicityRow, Record<string, never>>({
    queryKey: portalAdminKeys.publicities(),
    initialFilters: {},
    initialPageSize: 15,
    fetch: (q, signal) => portalAdminApi.publicities.list(q, signal),
  })
  const [editDlg, setEditDlg] = useState<{ row: PortalPublicityRow | null } | null>(null)
  const [toggleRow, setToggleRow] = useState<PortalPublicityRow | null>(null)

  const toggle = useMutation({
    mutationFn: (id: number) => portalAdminApi.publicities.toggle(id),
    // 返回体无服务端 message(null),成功文案按动作二选一(toggleRow 在确认时尚未被清)
    onSuccess: () => {
      toast.success(toggleRow?.active ? '申报期已结束' : '申报期已恢复')
      setToggleRow(null)
      void queryClient.invalidateQueries({ queryKey: portalAdminKeys.publicities() })
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e))
      setToggleRow(null)
    },
  })

  const columns: ColumnsType<PortalPublicityRow> = [
    { title: '标题', dataIndex: 'title', key: 'title', width: 200 },
    {
      title: '发布单位',
      dataIndex: 'author',
      key: 'author',
      width: 130,
      render: (_, row) => row.author ?? '',
    },
    {
      title: '申报期',
      dataIndex: 'range',
      key: 'range',
      width: 200,
      render: (_, row) =>
        `${row.startDate?.slice(0, 10) ?? '不限'} ~ ${row.endDate?.slice(0, 10) ?? '不限'}`,
    },
    {
      title: '状态',
      dataIndex: 'active',
      key: 'active',
      width: 90,
      render: (_, row) => (row.active ? <Tag color="success">进行中</Tag> : <Tag>已结束</Tag>),
    },
    {
      title: '发布时间',
      dataIndex: 'createTime',
      key: 'createTime',
      width: 160,
      render: (_, row) => formatDateTime(row.createTime),
    },
    {
      title: '操作',
      dataIndex: 'actions',
      key: 'actions',
      width: 160,
      render: (_, row) => (
        <Can permission={PERMS.portalPublicity.manage}>
          <Flex gap={4}>
            <Button size="small" variant="text" onClick={() => setEditDlg({ row })}>
              编辑
            </Button>
            <Button
              size="small"
              color={row.active ? 'danger' : 'green'}
              variant="text"
              onClick={() => setToggleRow(row)}
            >
              {row.active ? '结束' : '恢复'}
            </Button>
          </Flex>
        </Can>
      ),
    },
  ]

  return (
    <Flex vertical gap={16}>
      <Flex>
        <Can permission={PERMS.portalPublicity.manage}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ marginInlineStart: 'auto' }}
            onClick={() => setEditDlg({ row: null })}
          >
            发布公示
          </Button>
        </Can>
      </Flex>

      <PagedTable<PortalPublicityRow>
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

      {editDlg && <PublicityEditDialog row={editDlg.row} onClose={() => setEditDlg(null)} />}

      {toggleRow && (
        <ConfirmDialog
          open
          title="状态变更"
          message={
            toggleRow.active
              ? `确认结束「${toggleRow.title}」的申报?`
              : `确认恢复「${toggleRow.title}」为进行中?`
          }
          confirmText="确定"
          confirmColor="warning"
          busy={toggle.isPending}
          onClose={() => setToggleRow(null)}
          onConfirm={() => void toggle.mutateAsync(toggleRow.id)}
        />
      )}
    </Flex>
  )
}

interface PublicityForm {
  title: string
  author: string
  digest: string
  content: string
  sourceUrl: string
  startDate: string
  endDate: string
}

const emptyForm: PublicityForm = {
  title: '',
  author: '',
  digest: '',
  content: '',
  sourceUrl: '',
  startDate: '',
  endDate: '',
}

/** 发布/编辑弹窗外件:编辑模式先取详情(还原正文),就绪后挂表单内件;保存 mutation 由外件持有。 */
function PublicityEditDialog({
  row,
  onClose,
}: {
  row: PortalPublicityRow | null
  onClose: () => void
}) {
  const detail = useQuery({
    queryKey: portalAdminKeys.publicity(row?.id),
    queryFn: ({ signal }) => portalAdminApi.publicities.detail(row!.id, signal),
    enabled: !!row,
  })
  const save = useMutation({
    mutationFn: (form: PublicityForm) => {
      const body = {
        title: form.title,
        content: form.content,
        author: form.author || undefined,
        digest: form.digest || undefined,
        sourceUrl: form.sourceUrl || undefined,
        startDate: form.startDate || undefined,
        endDate: form.endDate || undefined,
      }
      if (row) return portalAdminApi.publicities.edit(row.id, body)
      return portalAdminApi.publicities.create(body)
    },
    onSuccess: () => {
      toast.success(row ? '保存成功' : '公示已发布')
      onClose()
    },
  })
  const ready = !row || !!detail.data
  return (
    <Modal
      open
      title={row ? '编辑公示' : '发布公示'}
      width={640}
      onCancel={onClose}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button
          key="ok"
          type="primary"
          htmlType="submit"
          form="publicity-form"
          loading={save.isPending}
        >
          保存
        </Button>,
      ]}
    >
      {!ready ? (
        <Typography.Text
          type="secondary"
          style={{ display: 'block', padding: '32px 0', textAlign: 'center' }}
        >
          加载中…
        </Typography.Text>
      ) : (
        <PublicityForm
          key={row?.id ?? 'new'}
          row={row}
          contentHtml={detail.data?.contentHtml ?? ''}
          error={save.error}
          onSubmit={(form) => void save.mutateAsync(form)}
        />
      )}
    </Modal>
  )
}

/** 表单内件:useState 初始值即回显(含 contentHtml 还原),提交经 onSubmit 交外件 mutation。 */
function PublicityForm({
  row,
  contentHtml,
  error,
  onSubmit,
}: {
  row: PortalPublicityRow | null
  contentHtml: string
  error?: unknown
  onSubmit: (form: PublicityForm) => void
}) {
  const [form, setForm] = useState<PublicityForm>(() => ({
    ...emptyForm,
    title: row?.title ?? '',
    author: row?.author ?? '',
    digest: row?.digest ?? '',
    content: contentHtml ? htmlToPlainText(contentHtml) : '',
    sourceUrl: row?.sourceUrl ?? '',
    startDate: row?.startDate?.slice(0, 10) ?? '',
    endDate: row?.endDate?.slice(0, 10) ?? '',
  }))

  return (
    <form
      id="publicity-form"
      onSubmit={(e) => {
        e.preventDefault()
        // 标题/正文必填交由原生约束校验(required)在提交前拦截并聚焦首个无效控件
        onSubmit(form)
      }}
    >
      <Flex vertical gap={16}>
        <Flex gap={8}>
          <div style={{ flex: 1 }}>
            <div style={{ marginBottom: 4 }}>
              <Typography.Text>标题</Typography.Text>
            </div>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ marginBottom: 4 }}>
              <Typography.Text>发布单位</Typography.Text>
            </div>
            <Input
              value={form.author}
              onChange={(e) => setForm({ ...form, author: e.target.value })}
              style={{ width: '100%' }}
            />
          </div>
        </Flex>
        <div>
          <div style={{ marginBottom: 4 }}>
            <Typography.Text>摘要</Typography.Text>
          </div>
          <Input
            value={form.digest}
            onChange={(e) => setForm({ ...form, digest: e.target.value })}
            style={{ width: '100%' }}
          />
        </div>
        <div>
          <div style={{ marginBottom: 4 }}>
            <Typography.Text>正文</Typography.Text>
          </div>
          <Input.TextArea
            rows={8}
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
            placeholder="纯文本,空行分段;门户端按段落展示"
            required
            style={{ width: '100%' }}
          />
        </div>
        <div>
          <div style={{ marginBottom: 4 }}>
            <Typography.Text>原文链接</Typography.Text>
          </div>
          <Input
            value={form.sourceUrl}
            onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })}
            style={{ width: '100%' }}
          />
        </div>
        <Flex gap={8}>
          <div style={{ flex: 1 }}>
            <div style={{ marginBottom: 4 }}>
              <Typography.Text>申报开始</Typography.Text>
            </div>
            <DatePicker
              format="YYYY-MM-DD"
              style={{ width: '100%' }}
              value={form.startDate ? dayjs(form.startDate) : null}
              onChange={(v) => setForm({ ...form, startDate: v ? v.format('YYYY-MM-DD') : '' })}
            />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ marginBottom: 4 }}>
              <Typography.Text>申报结束</Typography.Text>
            </div>
            <DatePicker
              format="YYYY-MM-DD"
              style={{ width: '100%' }}
              value={form.endDate ? dayjs(form.endDate) : null}
              onChange={(v) => setForm({ ...form, endDate: v ? v.format('YYYY-MM-DD') : '' })}
            />
          </div>
        </Flex>
        {error != null && <Alert type="error" title={apiErrorMessage(error)} />}
      </Flex>
    </form>
  )
}
