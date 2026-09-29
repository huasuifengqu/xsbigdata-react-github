import { DEVICE_CATEGORIES, devicesApi, type DeviceModelRow } from '@/api/devices'

import { PERMS } from '@/api/perms'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { deviceClassKeys, deviceModelKeys } from '@shared/api/queries'

import { useQuery } from '@tanstack/react-query'

import type { ColumnsType } from 'antd/es/table'

const fields = [
  { name: 'name', label: '型号名称', control: 'text', required: true },
  {
    name: 'category',
    label: '用途',
    control: 'select',
    required: true,
    options: DEVICE_CATEGORIES,
  },
  {
    name: 'classId',
    label: '设备类别',
    control: 'select',
    options: [] as { value: number; label: string }[],
  },
  { name: 'signalType', label: '信号类型', control: 'text' },
  { name: 'dataUnit', label: '数据单位', control: 'text' },
  { name: 'rangeMin', label: '量程下限', control: 'number' },
  { name: 'rangeMax', label: '量程上限', control: 'number' },
  { name: 'supplier', label: '供应商', control: 'text' },
] as const

/** 设备型号:无启停端点(后端 State 字段仅作记录值);量程双字段并列展示。 */
export function DeviceModelPage() {
  const classItems = useQuery({
    queryKey: deviceClassKeys.items(),
    queryFn: ({ signal }) => devicesApi.deviceClasses.items(signal),
  })
  const classOptions = (classItems.data ?? []).map((c) => ({ value: c.id, label: c.name }))
  const formFields = fields.map((f) => (f.name === 'classId' ? { ...f, options: classOptions } : f))

  const columns: ColumnsType<DeviceModelRow> = [
    { title: '型号名称', dataIndex: 'name', key: 'name', width: 140 },
    {
      title: '用途',
      dataIndex: 'category',
      key: 'category',
      width: 90,
      render: (_, row) =>
        DEVICE_CATEGORIES.find((c) => c.value === row.category)?.label ?? row.category,
    },
    {
      title: '设备类别',
      dataIndex: 'className',
      key: 'className',
      width: 110,
      render: (_, row) => row.className ?? '',
    },
    {
      title: '信号类型',
      dataIndex: 'signalType',
      key: 'signalType',
      width: 100,
      render: (_, row) => row.signalType ?? '',
    },
    {
      title: '数据单位',
      dataIndex: 'dataUnit',
      key: 'dataUnit',
      width: 90,
      render: (_, row) => row.dataUnit ?? '',
    },
    {
      title: '量程',
      dataIndex: 'rangeMin',
      key: 'rangeMin',
      width: 130,
      render: (_, row) =>
        row.rangeMin != null || row.rangeMax != null
          ? `${row.rangeMin ?? '-∞'} ~ ${row.rangeMax ?? '+∞'}`
          : '',
    },
    {
      title: '供应商',
      dataIndex: 'supplier',
      key: 'supplier',
      width: 110,
      render: (_, row) => row.supplier ?? '',
    },
  ]

  return (
    <CrudListPage<DeviceModelRow>
      queryKey={deviceModelKeys.all}
      entityLabel="设备型号"
      keywordPlaceholder="型号名称"
      filters={[{ name: 'category', label: '用途', options: DEVICE_CATEGORIES }]}
      api={devicesApi.deviceModels}
      columns={columns}
      fields={formFields}
      perms={{
        add: PERMS.deviceModel.add,
        edit: PERMS.deviceModel.edit,
        delete: PERMS.deviceModel.delete,
      }}
      deleteLabel={(row) => `设备型号「${row.name}」`}
      formWidth={560}
      actionWidth={140}
      toForm={(row) =>
        row
          ? {
              name: row.name,
              category: row.category,
              classId: row.classId ?? '',
              signalType: row.signalType ?? '',
              dataUnit: row.dataUnit ?? '',
              rangeMin: row.rangeMin,
              rangeMax: row.rangeMax,
              supplier: row.supplier ?? '',
              formula: row.formula ?? '',
              paramValue: row.paramValue ?? '',
              sortOrder: row.sortOrder,
              memo: row.memo ?? '',
            }
          : {
              name: '',
              category: 'Sensor',
              classId: '',
              signalType: '',
              dataUnit: '',
              rangeMin: null,
              rangeMax: null,
              supplier: '',
              formula: '',
              paramValue: '',
              sortOrder: 0,
              memo: '',
            }
      }
      toBody={(values) => ({ ...values })}
    />
  )
}
