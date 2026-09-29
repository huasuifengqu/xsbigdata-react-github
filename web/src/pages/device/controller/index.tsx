import { devicesApi, type ControllerRow } from '@/api/devices'

import { PERMS } from '@/api/perms'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { OnlineStateChip } from '@/components/OnlineStateChip'

import { commKeys, deviceModelKeys, plotKeys } from '@shared/api/queries'

import { controllerKeys } from '@shared/api/queries'

import { useQuery } from '@tanstack/react-query'

import type { ColumnsType } from 'antd/es/table'

/** 控制器台账:与传感器同构;开关列为只读展示(远程控制在监控中心)。 */
export function ControllerPage() {
  const models = useQuery({
    queryKey: deviceModelKeys.items('Controller'),
    queryFn: ({ signal }) => devicesApi.deviceModels.items('Controller', signal),
  })
  const comms = useQuery({
    queryKey: commKeys.items(),
    queryFn: ({ signal }) => devicesApi.comms.items(signal),
  })
  const plots = useQuery({
    queryKey: plotKeys.items(),
    queryFn: ({ signal }) => devicesApi.plots.items(signal),
  })

  const modelOptions = (models.data ?? []).map((m) => ({ value: m.id, label: m.name }))
  const commOptions = (comms.data ?? []).map((c) => ({ value: c.id, label: c.name }))
  const plotOptions = (plots.data ?? []).map((p) => ({ value: p.id, label: p.name }))

  const fields = [
    { name: 'code', label: '编号', control: 'text', required: true },
    { name: 'name', label: '名称', control: 'text', required: true },
    { name: 'modelId', label: '型号', control: 'select', required: true, options: modelOptions },
    { name: 'commDeviceId', label: '通讯设备', control: 'select', options: commOptions },
    { name: 'plotId', label: '地块', control: 'select', options: plotOptions },
    { name: 'memo', label: '备注', control: 'textarea' },
  ] as const

  const columns: ColumnsType<ControllerRow> = [
    { title: '编号', dataIndex: 'code', key: 'code', width: 110 },
    { title: '名称', dataIndex: 'name', key: 'name', width: 130 },
    { title: '型号', dataIndex: 'modelName', key: 'modelName', width: 120 },
    {
      title: '通讯设备',
      dataIndex: 'commDeviceName',
      key: 'commDeviceName',
      width: 120,
      render: (_, row) => row.commDeviceName ?? '',
    },
    {
      title: '地块(基地)',
      dataIndex: 'plotName',
      key: 'plotName',
      width: 150,
      render: (_, row) =>
        row.plotName ? (row.baseName ? `${row.plotName}(${row.baseName})` : row.plotName) : '',
    },
    {
      title: '开关',
      dataIndex: 'onOff',
      key: 'onOff',
      width: 70,
      render: (_, row) => (row.onOff ? '开' : '关'),
    },
    {
      title: '在线',
      dataIndex: 'onlineState',
      key: 'onlineState',
      width: 80,
      render: (_, row) => <OnlineStateChip state={row.onlineState} />,
    },
  ]

  return (
    <CrudListPage<ControllerRow>
      queryKey={controllerKeys.all}
      entityLabel="控制器"
      keywordPlaceholder="名称/编号"
      filters={[{ name: 'plotId', label: '地块', options: plotOptions, width: 180 }]}
      api={devicesApi.controllers}
      columns={columns}
      fields={fields}
      perms={{
        add: PERMS.controller.add,
        edit: PERMS.controller.edit,
        enable: PERMS.controller.enable,
        disable: PERMS.controller.disable,
        delete: PERMS.controller.delete,
      }}
      deleteLabel={(row) => `控制器「${row.name || row.code}」`}
      formWidth={560}
      actionWidth={230}
      toForm={(row) =>
        row
          ? {
              code: row.code,
              name: row.name,
              modelId: row.modelId,
              commDeviceId: row.commDeviceId ?? '',
              plotId: row.plotId ?? '',
              travelOperation: '',
              travelTime: null,
              traveCode: '',
              portNum: null,
              sortOrder: row.sortOrder,
              memo: row.memo ?? '',
            }
          : {
              code: '',
              name: '',
              modelId: '',
              commDeviceId: '',
              plotId: '',
              travelOperation: '',
              travelTime: null,
              traveCode: '',
              portNum: null,
              sortOrder: 0,
              memo: '',
            }
      }
      toBody={(values) => ({ ...values })}
    />
  )
}
