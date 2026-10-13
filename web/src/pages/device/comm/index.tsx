import { archivesApi } from '@/api/archives'

import { devicesApi, type CommRow } from '@/api/devices'

import { PERMS } from '@/api/perms'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { baseKeys, commKeys, deviceModelKeys } from '@shared/api/queries'

import { useQuery } from '@tanstack/react-query'

import type { ColumnsType } from 'antd/es/table'

/** 通讯设备台账。 */
export function CommPage() {
  const models = useQuery({
    queryKey: deviceModelKeys.items('Comm'),
    queryFn: ({ signal }) => devicesApi.deviceModels.items('Comm', signal),
  })
  const bases = useQuery({
    queryKey: baseKeys.items(),
    queryFn: ({ signal }) => archivesApi.bases.items(signal),
  })

  const modelOptions = (models.data ?? []).map((m) => ({ value: m.id, label: m.name }))
  const baseOptions = (bases.data ?? []).map((b) => ({ value: b.id, label: b.name }))

  const fields = [
    { name: 'code', label: '编号', control: 'text', required: true },
    { name: 'name', label: '名称', control: 'text', required: true },
    { name: 'modelId', label: '型号', control: 'select', required: true, options: modelOptions },
    { name: 'serialNumber', label: '序列号', control: 'text' },
    { name: 'codeAddress', label: '地址码', control: 'text' },
    { name: 'interval', label: '采集间隔(秒)', control: 'number', precision: 0, min: 1 },
    { name: 'baseId', label: '所属基地', control: 'select', required: true, options: baseOptions },
    { name: 'sortOrder', label: '排序', control: 'number', precision: 0 },
    { name: 'memo', label: '备注', control: 'textarea' },
  ] as const

  const columns: ColumnsType<CommRow> = [
    { title: '编号', dataIndex: 'code', key: 'code', width: 110 },
    { title: '名称', dataIndex: 'name', key: 'name', width: 130 },
    { title: '型号', dataIndex: 'modelName', key: 'modelName', width: 120 },
    {
      title: '序列号',
      dataIndex: 'serialNumber',
      key: 'serialNumber',
      width: 130,
      render: (_, row) => row.serialNumber ?? '',
    },
    {
      title: '地址码',
      dataIndex: 'codeAddress',
      key: 'codeAddress',
      width: 90,
      render: (_, row) => row.codeAddress ?? '',
    },
    {
      title: '采集间隔(秒)',
      dataIndex: 'interval',
      key: 'interval',
      width: 100,
      render: (_, row) => row.interval ?? '',
    },
    { title: '所属基地', dataIndex: 'baseName', key: 'baseName', width: 120 },
  ]

  return (
    <CrudListPage<CommRow>
      queryKey={commKeys.all}
      entityLabel="通讯设备"
      keywordPlaceholder="名称/编号"
      filters={[{ name: 'baseId', label: '所属基地', options: baseOptions, width: 180 }]}
      api={devicesApi.comms}
      columns={columns}
      fields={fields}
      perms={{
        add: PERMS.comm.add,
        edit: PERMS.comm.edit,
        enable: PERMS.comm.enable,
        disable: PERMS.comm.disable,
        delete: PERMS.comm.delete,
      }}
      deleteLabel={(row) => `通讯设备「${row.name || row.code}」`}
      formWidth={520}
      actionWidth={230}
      toForm={(row) =>
        row
          ? {
              code: row.code,
              name: row.name,
              modelId: row.modelId,
              serialNumber: row.serialNumber ?? '',
              codeAddress: row.codeAddress ?? '',
              interval: row.interval,
              baseId: row.baseId,
              sortOrder: row.sortOrder,
              memo: row.memo ?? '',
            }
          : {
              code: '',
              name: '',
              modelId: '',
              serialNumber: '',
              codeAddress: '',
              interval: null,
              baseId: '',
              sortOrder: 0,
              memo: '',
            }
      }
      toBody={(values) => ({ ...values })}
    />
  )
}
