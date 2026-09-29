import { devicesApi, type DeviceClassRow } from '@/api/devices'

import { PERMS } from '@/api/perms'

import { AppTable } from '@/components/AppTable'

import { Can } from '@/components/Can'


import { EntityFormDialog } from '@/components/EntityFormDialog'

import { toast } from '@/stores/toast'

import { PlusOutlined } from '@ant-design/icons'

import { apiErrorMessage } from '@shared/api/http'

import { deviceClassKeys } from '@shared/api/queries'

import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Alert, Button, Card, Flex, Tag } from 'antd'

import type { ColumnsType } from 'antd/es/table'

import { useState } from 'react'

/** 设备类别:全量小表(树形两级),自管实现(无分页/无启停)。 */
export function DeviceClassPage() {
  const queryClient = useQueryClient()
  const classes = useQuery({
    queryKey: deviceClassKeys.all,
    queryFn: ({ signal }) => devicesApi.deviceClasses.list(signal),
  })
  const rows = classes.data ?? []
  const [dlg, setDlg] = useState<{ row: DeviceClassRow | null } | null>(null)
  const [deleteRow, setDeleteRow] = useState<DeviceClassRow | null>(null)

  const save = useMutation({
    mutationFn: async (values: {
      id: number
      name: string
      parentId: number | null
      dataUnit: string
      sortOrder: number
      memo: string
    }) => {
      const { id, ...body } = values
      if (id) await devicesApi.deviceClasses.edit(id, body)
      else await devicesApi.deviceClasses.save(body)
    },
    onSuccess: () => {
      toast.success('保存成功')
      setDlg(null)
      void queryClient.invalidateQueries({ queryKey: deviceClassKeys.all })
    },
  })

  const remove = useMutation({
    mutationFn: (id: number) => devicesApi.deviceClasses.remove(id),
    onSuccess: () => {
      toast.success('删除成功')
      setDeleteRow(null)
      void queryClient.invalidateQueries({ queryKey: deviceClassKeys.all })
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e))
      setDeleteRow(null)
    },
  })

  const fields = [
    { name: 'name', label: '类别名称', control: 'text', required: true },
    {
      name: 'parentId',
      label: '父类别',
      control: 'select',
      options: rows
        .filter((r) => r.id !== dlg?.row?.id)
        .map((r) => ({ value: r.id, label: r.name })),
    },
    { name: 'dataUnit', label: '数据单位', control: 'text', placeholder: '如 ℃、%、m/s' },
    { name: 'sortOrder', label: '排序', control: 'number', precision: 0, min: 0 },
    { name: 'memo', label: '备注', control: 'textarea' },
  ] as const

  const columns: ColumnsType<DeviceClassRow> = [
    { title: '类别名称', dataIndex: 'name', key: 'name', width: 140 },
    {
      title: '父类别',
      dataIndex: 'parentName',
      key: 'parentName',
      width: 120,
      render: (_, row) => row.parentName ?? '',
    },
    {
      title: '数据单位',
      dataIndex: 'dataUnit',
      key: 'dataUnit',
      width: 100,
      render: (_, row) => row.dataUnit ?? '',
    },
    { title: '排序', dataIndex: 'sortOrder', key: 'sortOrder', width: 70 },
    {
      title: '状态',
      dataIndex: 'state',
      key: 'state',
      width: 80,
      render: (_, row) =>
        row.state ? <Tag color="success">启用</Tag> : <Tag color="error">禁用</Tag>,
    },
    { title: '备注', dataIndex: 'memo', key: 'memo', width: 140, ellipsis: true },
    {
      title: '操作',
      key: 'actions',
      width: 140,
      render: (_, row) => (
        <Flex gap={4}>
          <Can permission={PERMS.deviceClass.edit}>
            <Button size="small" variant="text" onClick={() => setDlg({ row })}>
              编辑
            </Button>
          </Can>
          <Can permission={PERMS.deviceClass.delete}>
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
      <Flex>
        <Can permission={PERMS.deviceClass.add}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ marginInlineStart: 'auto' }}
            onClick={() => setDlg({ row: null })}
          >
            新增类别
          </Button>
        </Can>
      </Flex>

      {classes.isError ? (
        <Alert type="error" title="类别清单加载失败" />
      ) : (
        <Card size="small">
          <AppTable<DeviceClassRow>
            rows={rows}
            columns={columns}
            loading={classes.isPending}
            pagination={false}
            scroll={{ x: 790 }}
          />
        </Card>
      )}

      {dlg && (
        <EntityFormDialog
          title={dlg.row ? `编辑类别:${dlg.row.name}` : '新增类别'}
          width={460}
          saving={save.isPending}
          fields={fields}
          values={
            dlg.row
              ? {
                  name: dlg.row.name,
                  parentId: dlg.row.parentId ?? '',
                  dataUnit: dlg.row.dataUnit ?? '',
                  sortOrder: dlg.row.sortOrder,
                  memo: dlg.row.memo ?? '',
                }
              : { name: '', parentId: '', dataUnit: '', sortOrder: 0, memo: '' }
          }
          onSave={(values) =>
            void save.mutateAsync({
              id: dlg.row?.id ?? 0,
              name: String(values.name ?? ''),
              parentId: values.parentId === '' ? null : Number(values.parentId),
              dataUnit: String(values.dataUnit ?? ''),
              sortOrder: Number(values.sortOrder ?? 0),
              memo: String(values.memo ?? ''),
            })
          }
          onClose={() => setDlg(null)}
          extra={save.isError && <Alert type="error" title={apiErrorMessage(save.error)} />}
        />
      )}

      {deleteRow && (
        <ConfirmDialog
          open
          title="删除确认"
          message={`确认删除类别「${deleteRow.name}」?`}
          busy={remove.isPending}
          onClose={() => setDeleteRow(null)}
          onConfirm={() => void remove.mutateAsync(deleteRow.id)}
        />
      )}
    </Flex>
  )
}
