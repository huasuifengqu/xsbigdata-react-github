import { archivesApi, type BaseRow, type BaseSaveBody } from '@/api/archives'

import { INDUSTRIES, PERMS } from '@/api/perms'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { baseKeys } from '@shared/api/queries'

import { formatDateTime } from '@shared/utils/format'

import type { ColumnsType } from 'antd/es/table'

const fields = [
  { name: 'name', label: '名称', control: 'text', required: true },
  {
    name: 'industry',
    label: '所属产业',
    control: 'select',
    multiple: true,
    options: INDUSTRIES.map((value) => ({ value, label: value })),
  },
  { name: 'address', label: '地址', control: 'text' },
  { name: 'contact', label: '联系人', control: 'text' },
  { name: 'phone', label: '电话', control: 'text' },
  { name: 'sortOrder', label: '排序', control: 'number', precision: 0 },
  { name: 'memo', label: '备注', control: 'textarea' },
] as const

/** 基地管理:CrudTable 型配置驱动页;briefIntro 无控件但随提交体保留。 */
export function BaseListPage() {
  const columns: ColumnsType<BaseRow> = [
    { title: '名称', dataIndex: 'name', key: 'name', width: 140 },
    {
      title: '所属产业',
      dataIndex: 'industry',
      width: 150,
      render: (_, row) => row.industry || '未设置',
    },
    {
      title: '地址',
      dataIndex: 'address',
      key: 'address',
      width: 160,
      render: (_, row) => row.address ?? '',
    },
    {
      title: '联系人',
      dataIndex: 'contact',
      key: 'contact',
      width: 90,
      render: (_, row) => row.contact ?? '',
    },
    {
      title: '电话',
      dataIndex: 'phone',
      key: 'phone',
      width: 120,
      render: (_, row) => row.phone ?? '',
    },
    { title: '地块数', dataIndex: 'plotCount', key: 'plotCount', width: 80 },
    { title: '排序', dataIndex: 'sortOrder', key: 'sortOrder', width: 70 },
    {
      title: '创建时间',
      dataIndex: 'createTime',
      key: 'createTime',
      width: 170,
      render: (_, row) => formatDateTime(row.createTime),
    },
    {
      title: '备注',
      dataIndex: 'memo',
      key: 'memo',
      width: 140,
      render: (_, row) => row.memo ?? '',
    },
  ]

  return (
    <CrudListPage<BaseRow>
      queryKey={baseKeys.all}
      entityLabel="基地"
      keywordPlaceholder="名称"
      api={archivesApi.bases}
      columns={columns}
      fields={fields}
      perms={{
        add: PERMS.base.add,
        edit: PERMS.base.edit,
        enable: PERMS.base.edit,
        delete: PERMS.base.delete,
      }}
      deleteLabel={(row) => `基地「${row.name}」`}
      formWidth={520}
      actionWidth={200}
      toForm={(row) =>
        row
          ? {
              name: row.name,
              industry: row.industry?.split(/[,，、]/).filter(Boolean) ?? [],
              address: row.address ?? '',
              contact: row.contact ?? '',
              phone: row.phone ?? '',
              sortOrder: row.sortOrder,
              memo: row.memo ?? '',
              briefIntro: row.briefIntro ?? '',
            }
          : {
              name: '',
              industry: [],
              address: '',
              contact: '',
              phone: '',
              sortOrder: 0,
              memo: '',
              briefIntro: '',
            }
      }
      toBody={(values) =>
        ({
          industry: Array.isArray(values.industry) ? values.industry.join(',') : '',
          name: String(values.name ?? ''),
          address: String(values.address ?? ''),
          contact: String(values.contact ?? ''),
          phone: String(values.phone ?? ''),
          briefIntro: String(values.briefIntro ?? ''),
          sortOrder: Number(values.sortOrder ?? 0),
          memo: String(values.memo ?? ''),
        }) satisfies BaseSaveBody
      }
    />
  )
}
