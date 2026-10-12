import { adminApi, type UserRow } from '@/api/admin'
import { authApi } from '@/api/auth'
import { PERMS } from '@/api/perms'
import { AppTable } from '@/components/AppTable'
import { Can } from '@/components/Can'
import { EntityFormDialog, type FormValues } from '@/components/EntityFormDialog'
import { PasswordPolicyHint } from '@/components/PasswordPolicyHint'
import { toast } from '@/stores/toast'
import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { valibotResolver } from '@hookform/resolvers/valibot'
import { apiErrorMessage } from '@shared/api/http'
import { baseKeys, roleKeys, userKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { useGuardedSubmit } from '@shared/hooks/useGuardedSubmit'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { adminResetPwdSchema, type AdminResetPwdForm } from '@shared/schema/auth'
import { busyModalClose } from '@shared/utils/dialogClose'
import { formatDateTime } from '@shared/utils/format'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Flex, Input, Modal, Select, Space, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'

// 初始密码不再前置强度校验(密码方案批次 4):15 位四类 + 三层黑名单 + 自定义违禁词
// 全部由服务端 PasswordPolicy 权威校验,前端只留 EntityFormDialog 的占位必填闸
const userFormFields = [
  {
    name: 'username',
    label: '用户名',
    control: 'text',
    required: true,
    placeholder: '登录账号,创建后不可修改',
  },
  { name: 'displayName', label: '姓名', control: 'text', required: true },
  {
    name: 'password',
    label: '初始密码',
    control: 'password',
    required: true,
    addOnly: true,
    autoComplete: 'new-password',
  },
  { name: 'remark', label: '备注', control: 'textarea' },
  { name: 'state', label: '启用', control: 'switch' },
] as const

/** 用户管理:列表 + 角色分配/基地归属/重置密码三个附加弹窗。 */
export function UserListPage() {
  const queryClient = useQueryClient()
  const list = usePagedQuery<UserRow, { keyword: string }>({
    queryKey: userKeys.all,
    initialFilters: { keyword: '' },
    fetch: (q, signal) => adminApi.users.list(q, signal),
  })

  const [editDlg, setEditDlg] = useState<{ row: UserRow | null } | null>(null)
  const [deleteRow, setDeleteRow] = useState<UserRow | null>(null)
  const [roleDlg, setRoleDlg] = useState<UserRow | null>(null)
  const [baseDlg, setBaseDlg] = useState<UserRow | null>(null)
  const [resetPwdRow, setResetPwdRow] = useState<UserRow | null>(null)

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: userKeys.all })

  const saveEdit = useMutation({
    mutationFn: async ({
      row,
      values,
      key,
    }: {
      row: UserRow | null
      values: FormValues
      key: string
    }) => {
      if (row) {
        await adminApi.users.edit(row.id, {
          displayName: String(values.displayName ?? ''),
          state: Boolean(values.state),
          remark: String(values.remark ?? ''),
        })
      } else {
        await adminApi.users.add(
          {
            username: String(values.username ?? ''),
            displayName: String(values.displayName ?? ''),
            password: String(values.password ?? ''),
            remark: String(values.remark ?? ''),
          },
          key,
        )
      }
    },
    onSuccess: () => {
      toast.success('保存成功')
      setEditDlg(null)
      invalidate()
    },
  })

  // 提交防重(R4-2):busy 期吞重入 + 成功后再点换新键
  const submitGuard = useGuardedSubmit(saveEdit)

  const removeUser = useMutation({
    mutationFn: (id: number) => adminApi.users.remove(id),
    onSuccess: () => {
      toast.success('删除成功')
      setDeleteRow(null)
      invalidate()
    },
  })

  const resetPwd = useMutation({
    mutationFn: ({ id, password }: { id: number; password: string }) =>
      adminApi.users.resetPassword(id, password),
    onSuccess: () => {
      toast.success('密码已重置')
      setResetPwdRow(null)
    },
  })

  const columns: ColumnsType<UserRow> = [
    { title: '用户名', dataIndex: 'username', key: 'username', width: 120 },
    { title: '姓名', dataIndex: 'displayName', key: 'displayName', width: 120 },
    {
      title: '角色',
      key: 'roles',
      width: 160,
      render: (_, row) =>
        row.roles.length > 0 ? (
          <Space size={[4, 4]} wrap>
            {row.roles.map((r) => (
              <Tag key={r}>{r}</Tag>
            ))}
          </Space>
        ) : (
          '—'
        ),
    },
    {
      title: '可访问基地',
      key: 'baseNames',
      width: 180,
      render: (_, row) =>
        row.baseNames.length > 0 ? (
          <Space size={[4, 4]} wrap>
            {row.baseNames.map((b) => (
              <Tag key={b}>{b}</Tag>
            ))}
          </Space>
        ) : (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            未关联(看不到业务数据)
          </Typography.Text>
        ),
    },
    {
      title: '备注',
      dataIndex: 'remark',
      key: 'remark',
      width: 140,
      render: (_, row) => row.remark ?? '',
    },
    {
      title: '创建时间',
      dataIndex: 'createTime',
      key: 'createTime',
      width: 160,
      render: (_, row) => formatDateTime(row.createTime),
    },
    {
      title: '操作',
      key: 'actions',
      width: 380,
      render: (_, row) => (
        <Flex gap={4}>
          <Can permission={PERMS.user.edit}>
            <Button size="small" variant="text" onClick={() => setEditDlg({ row })}>
              编辑
            </Button>
            <Button size="small" variant="text" onClick={() => setBaseDlg(row)}>
              基地归属
            </Button>
          </Can>
          <Can permission={PERMS.user.resetPwd}>
            <Button size="small" variant="text" onClick={() => setResetPwdRow(row)}>
              重置密码
            </Button>
          </Can>
          <Can permission={PERMS.user.assignRole}>
            <Button size="small" variant="text" onClick={() => setRoleDlg(row)}>
              分配角色
            </Button>
          </Can>
          <Can permission={PERMS.user.delete}>
            <Button size="small" color="danger" variant="text" onClick={() => setDeleteRow(row)}>
              删除
            </Button>
          </Can>
        </Flex>
      ),
    },
  ]

  return (
    <Flex vertical gap={16}>
      <Flex align="center" gap={8}>
        <Input
          size="small"
          style={{ width: 240 }}
          placeholder="用户名/姓名"
          prefix={<SearchOutlined />}
          value={String(list.draftFilters.keyword ?? '')}
          onChange={(e) => list.setDraft({ keyword: e.target.value })}
          onPressEnter={() => list.commit()}
          allowClear
        />
        <Button onClick={() => list.commit()}>查询</Button>
        <Can permission={PERMS.user.add}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ marginInlineStart: 'auto' }}
            onClick={() => setEditDlg({ row: null })}
          >
            新增用户
          </Button>
        </Can>
      </Flex>

      {list.isError ? (
        // 加载错误臂文案统一经 apiErrorMessage 收口(与 CrudListPage 加载错误臂同口径):
        // ApiError 透传服务端中文,其余异常落兜底,不直出 error.message 防技术细节泄漏
        <Alert type="error" title={apiErrorMessage(list.error, '用户清单加载失败')} />
      ) : (
        <Card size="small">
          <AppTable<UserRow>
            rows={list.rows}
            columns={columns}
            loading={list.isPending}
            scroll={{ x: 1080 }}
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
          title={editDlg.row ? `编辑用户:${editDlg.row.username}` : '新增用户'}
          width={440}
          mode={editDlg.row ? 'edit' : 'create'}
          saving={submitGuard.busy}
          values={
            editDlg.row
              ? {
                  username: editDlg.row.username,
                  displayName: editDlg.row.displayName,
                  password: '',
                  remark: editDlg.row.remark ?? '',
                  state: editDlg.row.state,
                }
              : { username: '', displayName: '', password: '', remark: '', state: true }
          }
          fields={userFormFields}
          onSave={(values) =>
            submitGuard.run((key) => void saveEdit.mutateAsync({ row: editDlg.row, values, key }))
          }
          onClose={() => setEditDlg(null)}
          extra={
            <>
              <PasswordPolicyHint />
              {saveEdit.isError && <Alert type="error" title={apiErrorMessage(saveEdit.error)} />}
            </>
          }
        />
      )}

      {deleteRow && (
        <ConfirmDialog
          open
          title="删除确认"
          message={`确认删除用户「${deleteRow.username}」?`}
          busy={removeUser.isPending}
          error={removeUser.isError ? apiErrorMessage(removeUser.error) : null}
          onClose={() => {
            // 失败残留的错误态随弹窗关闭复位,避免下次打开串显上一条的旧错误
            removeUser.reset()
            setDeleteRow(null)
          }}
          // mutate(非 mutateAsync):失败交由错误态驱动弹窗内 Alert,不产生逃逸 rejection
          onConfirm={() => removeUser.mutate(deleteRow.id)}
        />
      )}

      {resetPwdRow && (
        <ResetPwdDialog
          row={resetPwdRow}
          saving={resetPwd.isPending}
          error={resetPwd.isError ? apiErrorMessage(resetPwd.error) : null}
          onSubmit={(pwd) => resetPwd.mutate({ id: resetPwdRow.id, password: pwd })}
          onClose={() => setResetPwdRow(null)}
        />
      )}

      {roleDlg && <AssignRolesDialog user={roleDlg} onClose={() => setRoleDlg(null)} />}
      {baseDlg && <AssignBasesDialog user={baseDlg} onClose={() => setBaseDlg(null)} />}
    </Flex>
  )
}

/** 重置密码弹窗:强度交服务端权威校验(PasswordPolicyHint 实时提示),附「生成建议」
 * 拉服务端随机口令回填(可手改,提交仍吃服务端全量校验);成功后不刷新列表。 */
function ResetPwdDialog({
  row,
  saving,
  error,
  onSubmit,
  onClose,
}: {
  row: UserRow
  saving: boolean
  error: string | null
  onSubmit: (password: string) => void
  onClose: () => void
}) {
  // Controller 受控接线:register 直展依赖 ref.value 读值,antd Input 的 ref 是命令式句柄,会把键入值刷成 undefined
  const { control, handleSubmit, formState, setValue } = useForm<AdminResetPwdForm>({
    resolver: valibotResolver(adminResetPwdSchema),
    defaultValues: { password: '' },
  })
  // 「生成建议」(密码方案批次 4):产物经 Controller 受控 setValue 回填(antd Input ref 是
  // 命令式句柄,禁直接操作 input);回填即触发校验,管理员可再手改
  const suggest = useMutation({
    mutationFn: () => authApi.randomPassword(),
    onSuccess: (data) => {
      if (data) setValue('password', data.password, { shouldValidate: true })
    },
  })
  return (
    <Modal
      open
      title={`重置密码:${row.username}`}
      width={380}
      onCancel={onClose}
      destroyOnHidden
      {...busyModalClose(saving)}
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button key="ok" type="primary" htmlType="submit" form="reset-pwd-form" loading={saving}>
          确定
        </Button>,
      ]}
    >
      <form id="reset-pwd-form" noValidate onSubmit={handleSubmit((v) => onSubmit(v.password))}>
        <Flex vertical gap={16}>
          <div>
            <Flex align="center" justify="space-between" style={{ marginBottom: 4 }}>
              <Typography.Text>新密码</Typography.Text>
              <Button
                size="small"
                variant="text"
                loading={suggest.isPending}
                onClick={() => suggest.mutate()}
              >
                生成建议
              </Button>
            </Flex>
            {/* 救援通道口径:重置密码无条件连带关闭该用户的两步验证(服务端幂等清列),
                管理员事先无需知道目标是否开启 */}
            <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
              将同时关闭该用户的两步验证,如需继续使用须重新扫码绑定。
            </Typography.Text>
            <Controller
              name="password"
              control={control}
              render={({ field }) => (
                <Input.Password
                  {...field}
                  status={formState.errors.password ? 'error' : ''}
                  style={{ width: '100%' }}
                />
              )}
            />
            {formState.errors.password && (
              <div role="alert" style={{ marginTop: 2 }}>
                <Typography.Text type="danger">{formState.errors.password.message}</Typography.Text>
              </div>
            )}
            <div style={{ marginTop: 4 }}>
              <PasswordPolicyHint />
            </div>
          </div>
          {suggest.isError && (
            <Alert type="error" title={apiErrorMessage(suggest.error, '生成失败,请重试')} />
          )}
          {error && <Alert type="error" title={error} />}
        </Flex>
      </form>
    </Modal>
  )
}

/**
 * 分配角色:外件负责拉角色清单(loading 态),数据就绪才挂内件——内件的 useState 初始值
 * 可直接做"按角色名匹配回显"(列表只回角色名字符串),无需 echo effect。
 */
function AssignRolesDialog({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const roles = useQuery({
    queryKey: roleKeys.all,
    queryFn: ({ signal }) => adminApi.roles.list(signal),
  })
  return (
    <Modal open title={`分配角色:${user.username}`} width={380} onCancel={onClose} footer={null}>
      {roles.isError ? (
        <Alert type="error" title="角色清单加载失败" />
      ) : roles.data ? (
        <RolesForm
          key={roles.data.map((r) => r.id).join(',')}
          roles={roles.data}
          user={user}
          onClose={onClose}
        />
      ) : (
        <Typography.Text type="secondary">加载中…</Typography.Text>
      )}
    </Modal>
  )
}

function RolesForm({
  roles,
  user,
  onClose,
}: {
  roles: { id: number; name: string }[]
  user: UserRow
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<number[]>(() =>
    roles.filter((r) => user.roles.includes(r.name)).map((r) => r.id),
  )
  const save = useMutation({
    mutationFn: () => adminApi.users.assignRoles(user.id, selected),
    onSuccess: () => {
      toast.success('保存成功')
      onClose()
      // 分配结果落在用户行的角色标签上,失效用户域缓存让列表即时回拉
      void queryClient.invalidateQueries({ queryKey: userKeys.all })
    },
  })
  return (
    <Flex vertical gap={16}>
      <Select
        mode="multiple"
        style={{ width: '100%' }}
        placeholder="选择角色"
        value={selected}
        onChange={(v) => setSelected(v)}
        options={roles.map((r) => ({ value: r.id, label: r.name }))}
      />
      {save.isError && <Alert type="error" title={apiErrorMessage(save.error)} />}
      <Flex justify="flex-end" gap={8}>
        <Button onClick={onClose}>取消</Button>
        <Button type="primary" loading={save.isPending} onClick={() => void save.mutateAsync()}>
          保存
        </Button>
      </Flex>
    </Flex>
  )
}

/** 基地归属:打开时拉已关联基地 id 回显(与角色不同,走 id 接口);同用"数据就绪挂内件"模式。 */
function AssignBasesDialog({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const bases = useQuery({
    queryKey: baseKeys.items(),
    queryFn: ({ signal }) => adminApi.bases.items(signal),
  })
  const current = useQuery({
    queryKey: userKeys.bases(user.id),
    queryFn: ({ signal }) => adminApi.users.baseIds(user.id, signal),
  })
  const ready = bases.data && current.data
  return (
    <Modal open title={`基地归属:${user.username}`} width={380} onCancel={onClose} footer={null}>
      <Flex vertical gap={16}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          不关联任何基地将无法看到业务数据;变更后该用户刷新页面即生效。
        </Typography.Text>
        {bases.isError || current.isError ? (
          <Alert type="error" title="基地清单加载失败" />
        ) : ready ? (
          <BasesForm
            key={current.data?.join(',')}
            bases={bases.data!}
            current={current.data!}
            user={user}
            onClose={onClose}
          />
        ) : (
          <Typography.Text type="secondary">加载中…</Typography.Text>
        )}
      </Flex>
    </Modal>
  )
}

function BasesForm({
  bases,
  current,
  user,
  onClose,
}: {
  bases: { id: number; name: string }[]
  current: number[]
  user: UserRow
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<number[]>(current)
  const save = useMutation({
    mutationFn: () => adminApi.users.assignBases(user.id, selected),
    onSuccess: () => {
      toast.success('保存成功')
      onClose()
      // 归属结果落在用户行的基地标签上,失效用户域缓存让列表即时回拉
      void queryClient.invalidateQueries({ queryKey: userKeys.all })
    },
  })
  return (
    <Flex vertical gap={16}>
      <Select
        mode="multiple"
        style={{ width: '100%' }}
        placeholder="选择可访问基地"
        value={selected}
        onChange={(v) => setSelected(v)}
        options={bases.map((b) => ({ value: b.id, label: b.name }))}
      />
      {save.isError && <Alert type="error" title={apiErrorMessage(save.error)} />}
      <Flex justify="flex-end" gap={8}>
        <Button onClick={onClose}>取消</Button>
        <Button type="primary" loading={save.isPending} onClick={() => void save.mutateAsync()}>
          保存
        </Button>
      </Flex>
    </Flex>
  )
}
