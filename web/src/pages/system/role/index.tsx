import { adminApi, type RoleRow } from '@/api/admin'

import { PERMS } from '@/api/perms'

import { AppTable } from '@/components/AppTable'

import { Can } from '@/components/Can'

import { EntityFormDialog, type FormValues } from '@/components/EntityFormDialog'

import { MenuCheckTree } from '@/components/MenuCheckTree'

import { collectMenuIds, echoCheckedLeaves, toCheckNodes, type MenuCheckNode } from '@/lib/menuTree'

import { PlusOutlined } from '@ant-design/icons'

import { apiErrorMessage } from '@shared/api/http'

import { menuKeys, roleKeys } from '@shared/api/queries'

import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { formatDateTime } from '@shared/utils/format'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Alert, Button, Card, Flex, Modal, Spin, Typography } from 'antd'

import type { ColumnsType } from 'antd/es/table'

import { useState } from 'react'

const roleFormFields = [
  { name: 'name', label: '角色名', control: 'text', required: true },
  { name: 'remark', label: '备注', control: 'textarea' },
  { name: 'state', label: '状态', control: 'switch' },
  {
    name: 'dataScopeAll',
    label: '全域数据',
    control: 'switch',
    helperText: '开启后该角色用户无视基地关联,可见全部基地业务数据',
  },
] as const

/** 角色管理:全量列表(无分页)+ 编辑弹窗 + 菜单授权树。 */
export function RoleListPage() {
  const queryClient = useQueryClient()
  const roles = useQuery({
    queryKey: roleKeys.all,
    queryFn: ({ signal }) => adminApi.roles.list(signal),
  })
  const [editDlg, setEditDlg] = useState<{ row: RoleRow | null } | null>(null)
  const [authRole, setAuthRole] = useState<RoleRow | null>(null)
  const [deleteRow, setDeleteRow] = useState<RoleRow | null>(null)

  const saveEdit = useMutation({
    mutationFn: async ({ row, values }: { row: RoleRow | null; values: FormValues }) => {
      const body = {
        name: String(values.name ?? ''),
        remark: String(values.remark ?? ''),
        state: Boolean(values.state),
        dataScopeAll: Boolean(values.dataScopeAll),
      }
      if (row) await adminApi.roles.edit(row.id, body)
      else await adminApi.roles.add(body)
    },
    onSuccess: () => {
      setEditDlg(null)
      void queryClient.invalidateQueries({ queryKey: roleKeys.all })
    },
  })

  const removeRole = useMutation({
    mutationFn: (id: number) => adminApi.roles.remove(id),
    onSuccess: () => {
      setDeleteRow(null)
      void queryClient.invalidateQueries({ queryKey: roleKeys.all })
    },
  })

  const columns: ColumnsType<RoleRow> = [
    { title: '角色名', dataIndex: 'name', key: 'name', width: 140 },
    {
      title: '备注',
      dataIndex: 'remark',
      key: 'remark',
      width: 180,
      render: (_, row) => row.remark ?? '',
    },
    {
      title: '状态',
      dataIndex: 'state',
      key: 'state',
      width: 80,
      render: (_, row) =>
        row.state ? (
          <Typography.Text type="success">启用</Typography.Text>
        ) : (
          <Typography.Text type="danger">停用</Typography.Text>
        ),
    },
    {
      title: '数据范围',
      dataIndex: 'dataScopeAll',
      key: 'dataScopeAll',
      width: 100,
      render: (_, row) =>
        row.dataScopeAll ? (
          <Typography.Text type="warning">全域</Typography.Text>
        ) : (
          <Typography.Text type="secondary">按基地</Typography.Text>
        ),
    },
    { title: '用户数', dataIndex: 'userCount', key: 'userCount', width: 90 },
    { title: '菜单数', dataIndex: 'menuCount', key: 'menuCount', width: 90 },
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
      width: 220,
      render: (_, row) => {
        const builtIn = row.name === '超级管理员'
        return (
          <Flex gap={4} wrap="wrap">
            <Can permission={PERMS.role.auth}>
              <Button size="small" variant="text" onClick={() => setAuthRole(row)}>
                授权
              </Button>
            </Can>
            <Can permission={PERMS.role.edit}>
              <Button
                size="small"
                variant="text"
                disabled={builtIn}
                onClick={() => setEditDlg({ row })}
              >
                编辑
              </Button>
            </Can>
            <Can permission={PERMS.role.delete}>
              <Button
                size="small"
                color="danger"
                variant="text"
                disabled={builtIn}
                onClick={() => setDeleteRow(row)}
              >
                删除
              </Button>
            </Can>
          </Flex>
        )
      },
    },
  ]

  return (
    <Flex vertical gap={16}>
      <Flex>
        <Can permission={PERMS.role.add}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ marginInlineStart: 'auto' }}
            onClick={() => setEditDlg({ row: null })}
          >
            新增角色
          </Button>
        </Can>
      </Flex>

      {roles.isError ? (
        <Alert type="error" title={apiErrorMessage(roles.error, '角色清单加载失败')} />
      ) : (
        <Card size="small">
          {/* 全量列表不翻页:pagination={false} */}
          <AppTable<RoleRow>
            rows={roles.data ?? []}
            columns={columns}
            loading={roles.isPending}
            pagination={false}
            scroll={{ x: 1060 }}
          />
        </Card>
      )}

      {editDlg && (
        <EntityFormDialog
          title={editDlg.row ? `编辑角色:${editDlg.row.name}` : '新增角色'}
          width={440}
          saving={saveEdit.isPending}
          values={
            editDlg.row
              ? {
                  name: editDlg.row.name,
                  remark: editDlg.row.remark ?? '',
                  state: editDlg.row.state,
                  dataScopeAll: editDlg.row.dataScopeAll,
                }
              : { name: '', remark: '', state: true, dataScopeAll: false }
          }
          fields={roleFormFields}
          onSave={(values) => void saveEdit.mutateAsync({ row: editDlg.row, values })}
          onClose={() => setEditDlg(null)}
          extra={saveEdit.isError && <Alert type="error" title={apiErrorMessage(saveEdit.error)} />}
        />
      )}

      {deleteRow && (
        <ConfirmDialog
          open
          title="删除确认"
          message={`确认删除角色「${deleteRow.name}」?`}
          busy={removeRole.isPending}
          error={removeRole.isError ? apiErrorMessage(removeRole.error) : null}
          onClose={() => {
            // 失败残留的错误态随弹窗关闭复位,避免下次打开串显上一条的旧错误
            removeRole.reset()
            setDeleteRow(null)
          }}
          // mutate(非 mutateAsync):失败交由错误态驱动弹窗内 Alert,不产生逃逸 rejection
          onConfirm={() => removeRole.mutate(deleteRow.id)}
        />
      )}

      {authRole && <MenuAuthDialog role={authRole} onClose={() => setAuthRole(null)} />}
    </Flex>
  )
}

/**
 * 菜单授权弹窗:外件并行拉全树 + 已授权清单,就绪才挂内件——内件 useState 初始值直接
 * 做"叶子 ∩ 已授权"回显(父级靠级联推导呈现全勾/半勾),提交 = 全勾节点 ∪ 半勾祖先。
 */
function MenuAuthDialog({ role, onClose }: { role: RoleRow; onClose: () => void }) {
  const tree = useQuery({
    queryKey: menuKeys.all,
    queryFn: ({ signal }) => adminApi.menus.tree(signal),
  })
  const granted = useQuery({
    queryKey: roleKeys.menus(role.id),
    queryFn: ({ signal }) => adminApi.roles.menuIds(role.id, signal),
  })
  const ready = tree.data && granted.data
  return (
    <Modal
      open
      title={`菜单授权:${role.name}`}
      width={420}
      onCancel={onClose}
      footer={null}
      styles={{ body: { maxHeight: '60vh', overflowY: 'auto' } }}
    >
      {tree.isError || granted.isError ? (
        <Alert type="error" title="菜单授权数据加载失败" />
      ) : ready ? (
        <AuthTreeForm
          key={role.id}
          nodes={toCheckNodes(tree.data!)}
          granted={granted.data!}
          role={role}
          onClose={onClose}
        />
      ) : (
        <Flex justify="center" style={{ paddingBlock: 24 }}>
          <Spin />
        </Flex>
      )}
    </Modal>
  )
}

function AuthTreeForm({
  nodes,
  granted,
  role,
  onClose,
}: {
  nodes: MenuCheckNode[]
  granted: number[]
  role: RoleRow
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [checked, setChecked] = useState<Set<number>>(() =>
    echoCheckedLeaves(nodes, new Set(granted)),
  )
  const save = useMutation({
    mutationFn: () => adminApi.roles.assignMenus(role.id, collectMenuIds(nodes, checked)),
    onSuccess: () => {
      onClose()
      // 授权结果落在角色行的菜单数上,失效角色域缓存让列表即时回拉
      void queryClient.invalidateQueries({ queryKey: roleKeys.all })
    },
  })
  return (
    <Flex vertical gap={16}>
      {/* 权限生效时机:前端 me.permissions/me.menus 仅在整页刷新(重新拉 /api/auth/me)后更新 */}
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        保存后相关用户须刷新页面(或重新登录),新的菜单权限方可生效。
      </Typography.Text>
      <MenuCheckTree nodes={nodes} value={checked} onChange={setChecked} />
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
