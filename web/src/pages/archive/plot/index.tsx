import { archivesApi, type PlotRow, type PlotSaveBody } from '@/api/archives'

import { PERMS } from '@/api/perms'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { baseKeys, plotKeys } from '@shared/api/queries'

import { useQuery } from '@tanstack/react-query'

import type { ColumnsType } from 'antd/es/table'

const fields = [
  {
    name: 'baseId',
    label: '所属基地',
    control: 'select',
    required: true,
    options: [] as { value: number; label: string }[],
  },
  { name: 'name', label: '地块名称', control: 'text', required: true },
  { name: 'usage', label: '用途', control: 'text' },
  { name: 'acreage', label: '面积(亩)', control: 'number', precision: 2, min: 0 },
  {
    name: 'centerLng',
    label: '中心经度',
    control: 'number',
    precision: 6,
    min: -180,
    max: 180,
    placeholder: '经度',
  },
  {
    name: 'centerLat',
    label: '中心纬度',
    control: 'number',
    precision: 6,
    min: -90,
    max: 90,
    placeholder: '纬度',
  },
  { name: 'isMonitor', label: '纳入大屏', control: 'switch' },
  { name: 'sortOrder', label: '排序', control: 'number', precision: 0 },
  { name: 'memo', label: '备注', control: 'textarea' },
] as const

/** 地块管理:基地下拉筛选 + 级联表单(baseId 选项注入在组件内完成)。 */
export function PlotListPage() {
  // 表单 baseId 选项与筛选下拉共用 /api/bases/items(启用基地)
  const baseItems = useQuery({
    queryKey: baseKeys.items(),
    queryFn: ({ signal }) => archivesApi.bases.items(signal),
  })
  const baseOptions = (baseItems.data ?? []).map((b) => ({ value: b.id, label: b.name }))
  const formFields = fields.map((f) => (f.name === 'baseId' ? { ...f, options: baseOptions } : f))

  const columns: ColumnsType<PlotRow> = [
    { title: '所属基地', dataIndex: 'baseName', key: 'baseName', width: 120 },
    { title: '地块名称', dataIndex: 'name', key: 'name', width: 120 },
    {
      title: '用途',
      dataIndex: 'usage',
      key: 'usage',
      width: 90,
      render: (_, row) => row.usage ?? '',
    },
    {
      title: '面积(亩)',
      dataIndex: 'acreage',
      key: 'acreage',
      width: 100,
      render: (_, row) => row.acreage ?? '',
    },
    {
      title: '中心坐标',
      key: 'center',
      width: 150,
      render: (_, row) => (row.centerLng != null ? `${row.centerLng}, ${row.centerLat}` : ''),
    },
    {
      title: '纳入大屏',
      dataIndex: 'isMonitor',
      key: 'isMonitor',
      width: 90,
      render: (_, row) => (row.isMonitor ? '是' : ''),
    },
  ]

  return (
    <CrudListPage<PlotRow>
      queryKey={plotKeys.all}
      entityLabel="地块"
      keywordPlaceholder="地块名称"
      filters={[{ name: 'baseId', label: '所属基地', options: baseOptions, width: 180 }]}
      api={archivesApi.plots}
      columns={columns}
      fields={formFields}
      perms={{
        add: PERMS.plot.add,
        edit: PERMS.plot.edit,
        enable: PERMS.plot.edit,
        delete: PERMS.plot.delete,
      }}
      deleteLabel={(row) => `地块「${row.name}」`}
      formWidth={520}
      actionWidth={200}
      toForm={(row) =>
        row
          ? {
              baseId: row.baseId,
              name: row.name,
              usage: row.usage ?? '',
              acreage: row.acreage,
              centerLng: row.centerLng,
              centerLat: row.centerLat,
              isMonitor: row.isMonitor,
              sortOrder: row.sortOrder,
              memo: row.memo ?? '',
            }
          : {
              baseId: '',
              name: '',
              usage: '',
              acreage: null,
              centerLng: null,
              centerLat: null,
              isMonitor: false,
              sortOrder: 0,
              memo: '',
            }
      }
      toBody={(values) =>
        ({
          baseId: Number(values.baseId),
          name: String(values.name ?? ''),
          usage: String(values.usage ?? ''),
          acreage: values.acreage === null || values.acreage === '' ? null : Number(values.acreage),
          centerLng:
            values.centerLng === null || values.centerLng === '' ? null : Number(values.centerLng),
          centerLat:
            values.centerLat === null || values.centerLat === '' ? null : Number(values.centerLat),
          isMonitor: Boolean(values.isMonitor),
          sortOrder: Number(values.sortOrder ?? 0),
          memo: String(values.memo ?? ''),
        }) satisfies PlotSaveBody
      }
    />
  )
}
