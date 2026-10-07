import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { apiErrorMessage } from '@shared/api/http'
import type { PagedResult } from '@shared/api/types'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { useGuardedSubmit } from '@shared/hooks/useGuardedSubmit'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Flex, Input, Select } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { ReactNode } from 'react'
import { useState } from 'react'

import { toast } from '../../stores/toast'
import { AppTable } from '../AppTable'
import { Can } from '../Can'
import { EntityFormDialog, type FormField, type FormValues } from '../EntityFormDialog'

/**
 * 配置驱动 CRUD 列表页:
 * 关键词/下拉筛选 + 服务端分页表格 + 新增/编辑/启停/删除 与权限码控制。
 * 页面只需提供:api(五个可选操作)、columns(自行拼装,含 render)、
 * fields(编辑表单)、toForm/toBody(回填与提交体映射,可携带无控件字段)。
 * 删除/启停的确认与提示语义内聚于此;错误经 mutation onError 以 toast/弹窗内 Alert 呈现。
 */

export interface CrudApiOps<R> {
  list: (
    q: { page: number; pageSize: number; keyword?: string } & Record<string, unknown>,
    signal: AbortSignal,
  ) => Promise<PagedResult<R> | null>
  add?: (body: FormValues, idempotencyKey?: string) => Promise<unknown>
  edit?: (id: number, body: FormValues) => Promise<unknown>
  toggle?: (id: number, state: boolean) => Promise<unknown>
  remove?: (id: number) => Promise<unknown>
}

export interface CrudSelectFilter {
  name: string
  label: string
  width?: number
  options: readonly { value: string | number; label: string }[]
}

interface CrudListPageProps<R extends { id: number }> {
  queryKey: readonly string[]
  api: CrudApiOps<R>
  columns: ColumnsType<R>
  entityLabel: string
  fields: readonly FormField[]
  toForm: (row: R | null) => FormValues
  toBody: (values: FormValues, row: R | null) => FormValues
  perms: { add?: string; edit?: string; enable?: string; disable?: string; delete?: string }
  deleteLabel: (row: R) => string
  keywordPlaceholder?: string
  filters?: readonly CrudSelectFilter[]
  /** 初始(默认)筛选值(如审核页默认命中待审核状态)。 */
  initialFilters?: Record<string, unknown>
  initialPageSize?: number
  formWidth?: number
  actionWidth?: number
  /** 行操作列追加的自定义动作(在启停之前)。 */
  extraActions?: (row: R) => ReactNode
}

export function CrudListPage<R extends { id: number }>({
  queryKey,
  api,
  columns,
  entityLabel,
  fields,
  toForm,
  toBody,
  perms,
  deleteLabel,
  keywordPlaceholder,
  filters,
  initialFilters: initialFiltersProp,
  initialPageSize = 10,
  formWidth = 560,
  actionWidth = 200,
  extraActions,
}: CrudListPageProps<R>) {
  const queryClient = useQueryClient()
  const initialFilters: Record<string, unknown> = { keyword: '', ...initialFiltersProp }
  for (const f of filters ?? []) if (!(f.name in initialFilters)) initialFilters[f.name] = ''

  const list = usePagedQuery<R, Record<string, unknown>>({
    queryKey,
    initialFilters,
    initialPageSize,
    fetch: (q, signal) => api.list(q, signal),
  })

  const [editDlg, setEditDlg] = useState<{ row: R | null } | null>(null)
  const [deleteRow, setDeleteRow] = useState<R | null>(null)

  const invalidate = () => void queryClient.invalidateQueries({ queryKey })

  const saveEdit = useMutation({
    mutationFn: async ({
      row,
      values,
      key,
    }: {
      row: R | null
      values: FormValues
      key: string
    }) => {
      const body = toBody(values, row)
      // 编辑是 PUT(天然幂等)不带键;创建是挂幂等闸的 POST,键由守卫按提交会话持有
      if (row) await api.edit?.(row.id, body)
      else await api.add?.(body, key)
    },
    onSuccess: () => {
      toast.success('保存成功')
      setEditDlg(null)
      invalidate()
    },
  })

  // 提交防重(R4-2):busy 期吞重入 + 成功后再点换新键(失败重试不换键)
  const submitGuard = useGuardedSubmit(saveEdit)

  const toggle = useMutation({
    // M-T3:启停按钮按 api.toggle 在场渲染,但 mutation 定义与渲染门是两处代码——
    // 注入漏传时在此抛语义 Error(mutation 错误态/console 可诊断),而非 undefined
    // 调用的裸 TypeError;非空断言不再把"按钮已按在场门控"的约定压进运行期。
    mutationFn: ({ row, state }: { row: R; state: boolean }) => {
      if (!api.toggle) throw new Error('此视图未接入启停能力(api.toggle 未注入)')
      return api.toggle(row.id, state)
    },
    onSuccess: (_data, vars) => {
      toast.success(vars.state ? '已启用' : '已禁用')
      invalidate()
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  })

  const remove = useMutation({
    // M-T3:同 toggle——缺省即语义 Error,配置漏项可诊断(按 apiErrorMessage 口径,
    // 非 ApiError 的编程错误对用户只落兜底文案,技术细节留给 console)。
    mutationFn: (id: number) => {
      if (!api.remove) throw new Error('此视图未接入删除能力(api.remove 未注入)')
      return api.remove(id)
    },
    onSuccess: () => {
      toast.success('删除成功')
      setDeleteRow(null)
      invalidate()
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e))
      setDeleteRow(null)
    },
  })

  const hasFilterBar = !!filters?.length || !!keywordPlaceholder
  const allColumns: ColumnsType<R> = [
    ...columns,
    {
      title: '操作',
      key: 'actions',
      width: actionWidth,
      render: (_, row) => (
        <Flex gap={4}>
          {perms.edit && api.edit && (
            <Can permission={perms.edit}>
              <Button size="small" variant="text" onClick={() => setEditDlg({ row })}>
                编辑
              </Button>
            </Can>
          )}
          {extraActions?.(row)}
          {perms.enable && api.toggle && (
            <Can permission={perms.enable}>
              {/* 审查 N4:禁用动作需要 disable 权限(后端 state 端点挂 enable、禁用动作补校验
                  disable,前端按行状态选择所需权限,避免仅持 enable 的账号点击必 403);
                  启用动作只需 enable。未传 disable 的页面行为不变(只 gate enable)。 */}
              {rowState(row) && perms.disable ? (
                <Can permission={perms.disable}>
                  <Button
                    size="small"
                    color="gold"
                    variant="text"
                    onClick={() => void toggle.mutateAsync({ row, state: false })}
                  >
                    禁用
                  </Button>
                </Can>
              ) : (
                <Button
                  size="small"
                  color="green"
                  variant="text"
                  onClick={() => void toggle.mutateAsync({ row, state: true })}
                >
                  启用
                </Button>
              )}
            </Can>
          )}
          {perms.delete && api.remove && (
            <Can permission={perms.delete}>
              <Button size="small" color="danger" variant="text" onClick={() => setDeleteRow(row)}>
                删除
              </Button>
            </Can>
          )}
        </Flex>
      ),
    },
  ]

  return (
    <Flex vertical gap={16}>
      {hasFilterBar && (
        <Flex gap={8} wrap="wrap" align="center">
          {keywordPlaceholder && (
            <Input
              size="small"
              style={{ width: 220 }}
              placeholder={keywordPlaceholder}
              prefix={<SearchOutlined />}
              value={(list.draftFilters.keyword as string) ?? ''}
              onChange={(e) => list.setDraft({ keyword: e.target.value })}
              onPressEnter={() => list.commit()}
              allowClear
            />
          )}
          {filters?.map((f) => (
            <Select
              key={f.name}
              size="small"
              style={{ width: f.width ?? 160 }}
              value={(list.filters[f.name] ?? '') as string | number}
              options={[
                { value: '', label: `${f.label}:全部` },
                ...f.options.map((o) => ({ ...o })),
              ]}
              onChange={(v) => list.commit({ [f.name]: v })}
            />
          ))}
          <Button onClick={() => list.commit()}>查询</Button>
          {perms.add && api.add && (
            <Can permission={perms.add}>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                style={{ marginInlineStart: 'auto' }}
                onClick={() => setEditDlg({ row: null })}
              >
                新增{entityLabel}
              </Button>
            </Can>
          )}
        </Flex>
      )}

      {list.isError ? (
        // L-t3:instanceof 收窄取代 as Error 断言(三处加载错误臂同口径);ApiError 亦
        // 继承 Error,服务端文案照常透出,无 message 的异常落兜底
        <Alert
          type="error"
          title={
            list.error instanceof Error && list.error.message ? list.error.message : '加载失败'
          }
        />
      ) : (
        <Card size="small">
          <AppTable<R>
            rows={list.rows}
            columns={allColumns}
            loading={list.isPending}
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
      )}

      {editDlg && (
        <EntityFormDialog
          title={editDlg.row ? `编辑${entityLabel}` : `新增${entityLabel}`}
          width={formWidth}
          mode={editDlg.row ? 'edit' : 'create'}
          saving={submitGuard.busy}
          values={toForm(editDlg.row)}
          fields={fields}
          onSave={(values) =>
            submitGuard.run((key) => void saveEdit.mutateAsync({ row: editDlg.row, values, key }))
          }
          onClose={() => setEditDlg(null)}
          extra={saveEdit.isError && <Alert type="error" title={apiErrorMessage(saveEdit.error)} />}
        />
      )}

      {deleteRow && (
        <ConfirmDialog
          open
          title="删除确认"
          message={`确认删除${deleteLabel(deleteRow)}?`}
          busy={remove.isPending}
          onClose={() => setDeleteRow(null)}
          onConfirm={() => void remove.mutateAsync(deleteRow.id)}
        />
      )}
    </Flex>
  )
}

/** 行启用状态(行型统一有 state 布尔字段;缺失按启用处理)。 */
function rowState(row: unknown): boolean {
  return (row as { state?: boolean }).state ?? true
}
