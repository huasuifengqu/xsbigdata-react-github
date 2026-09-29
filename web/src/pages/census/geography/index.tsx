import { censusApi, type GeographyNode } from '@/api/census'

import { PERMS } from '@/api/perms'

import { Can } from '@/components/Can'


import { EntityFormDialog } from '@/components/EntityFormDialog'

import { toast } from '@/stores/toast'

import { PlusOutlined } from '@ant-design/icons'

import { apiErrorMessage } from '@shared/api/http'

import { censusKeys } from '@shared/api/queries'

import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Alert, Button, Card, Flex, Table } from 'antd'

import type { ColumnsType } from 'antd/es/table'

import { useState } from 'react'

interface GeoTreeNode {
  node: GeographyNode
  children: GeoTreeNode[]
}

/** 平铺节点 → 两级树(父不存在或 null 即根)。 */
function buildTree(nodes: GeographyNode[]): GeoTreeNode[] {
  const byId = new Map<number, GeoTreeNode>()
  for (const node of nodes) byId.set(node.id, { node, children: [] })
  const roots: GeoTreeNode[] = []
  for (const item of byId.values()) {
    const parent = item.node.parentId != null ? byId.get(item.node.parentId) : undefined
    if (parent) parent.children.push(item)
    else roots.push(item)
  }
  return roots
}

/** 收集全部节点 id:antd 树表默认折叠,受控全展开、不可折叠。 */
function collectIds(nodes: GeoTreeNode[]): number[] {
  return nodes.flatMap((n) => [n.node.id, ...collectIds(n.children)])
}

/** 地理信息:两级树表(无分页),upsert 保存。 */
export function GeographyPage() {
  const queryClient = useQueryClient()
  const tree = useQuery({
    queryKey: censusKeys.geographyTree(),
    queryFn: ({ signal }) => censusApi.geographies.tree(signal),
  })
  const nodes = tree.data ?? []
  const treeRows = buildTree(nodes)
  const expandedKeys = collectIds(treeRows)
  const parentOptions = nodes.map((n) => ({ value: n.id, label: n.name }))

  const [dlg, setDlg] = useState<{ row: GeographyNode | null } | null>(null)
  const [deleteRow, setDeleteRow] = useState<GeographyNode | null>(null)

  const save = useMutation({
    mutationFn: (values: {
      id: number
      parentId: number | null
      name: string
      area: number
      sortOrder: number
    }) =>
      censusApi.geographies.save({
        id: values.id,
        parentId: values.parentId,
        name: values.name,
        area: values.area,
        sortOrder: values.sortOrder,
        memo: '',
      }),
    onSuccess: () => {
      toast.success('保存成功')
      setDlg(null)
      void queryClient.invalidateQueries({ queryKey: censusKeys.geographies() })
    },
  })

  const remove = useMutation({
    mutationFn: (id: number) => censusApi.geographies.remove(id),
    onSuccess: () => {
      toast.success('删除成功')
      setDeleteRow(null)
      void queryClient.invalidateQueries({ queryKey: censusKeys.geographies() })
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e))
      setDeleteRow(null)
    },
  })

  const fields = [
    {
      name: 'name',
      label: '名称',
      control: 'text',
      required: true,
      placeholder: '锡山区/产业园/镇名',
    },
    { name: 'parentId', label: '上级', control: 'select', options: parentOptions },
    { name: 'area', label: '区域面积(亩)', control: 'number', min: 0 },
    { name: 'sortOrder', label: '排序', control: 'number', min: 0, precision: 0 },
  ] as const

  const columns: ColumnsType<GeoTreeNode> = [
    { title: '名称', dataIndex: ['node', 'name'], key: 'name', width: 180 },
    { title: '区域面积(亩)', dataIndex: ['node', 'area'], key: 'area', width: 140 },
    { title: '排序', dataIndex: ['node', 'sortOrder'], key: 'sortOrder', width: 80 },
    {
      title: '操作',
      key: 'actions',
      width: 130,
      render: (_, item) => (
        <Flex gap={4}>
          <Can permission={PERMS.censusCatalog.edit}>
            <Button size="small" variant="text" onClick={() => setDlg({ row: item.node })}>
              编辑
            </Button>
          </Can>
          <Can permission={PERMS.censusCatalog.delete}>
            <Button
              size="small"
              color="danger"
              variant="text"
              onClick={() => setDeleteRow(item.node)}
            >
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
        <Can permission={PERMS.censusCatalog.add}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ marginInlineStart: 'auto' }}
            onClick={() => setDlg({ row: null })}
          >
            新增地理域
          </Button>
        </Can>
      </Flex>

      {tree.isError ? (
        <Alert type="error" title="地理域加载失败" />
      ) : (
        <Card size="small">
          <Table<GeoTreeNode>
            rowKey={(r) => r.node.id}
            dataSource={treeRows}
            columns={columns}
            size="small"
            pagination={false}
            expandable={{ expandedRowKeys: expandedKeys }}
            scroll={{ x: 530 }}
          />
        </Card>
      )}

      {dlg && (
        <EntityFormDialog
          title={dlg.row ? `编辑地理域:${dlg.row.name}` : '新增地理域'}
          width={440}
          saving={save.isPending}
          fields={fields}
          values={
            dlg.row
              ? {
                  name: dlg.row.name,
                  parentId: dlg.row.parentId ?? '',
                  area: dlg.row.area,
                  sortOrder: dlg.row.sortOrder,
                }
              : { name: '', parentId: '', area: 0, sortOrder: 0 }
          }
          onSave={(values) =>
            void save.mutateAsync({
              id: dlg.row?.id ?? 0,
              parentId: values.parentId === '' ? null : Number(values.parentId),
              name: String(values.name ?? ''),
              area: Number(values.area ?? 0),
              sortOrder: Number(values.sortOrder ?? 0),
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
          message={`确认删除地理域「${deleteRow.name}」?`}
          busy={remove.isPending}
          onClose={() => setDeleteRow(null)}
          onConfirm={() => void remove.mutateAsync(deleteRow.id)}
        />
      )}
    </Flex>
  )
}
