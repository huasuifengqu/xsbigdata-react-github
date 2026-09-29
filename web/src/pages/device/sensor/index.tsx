import { devicesApi, type SensorRow } from '@/api/devices'

import { PERMS } from '@/api/perms'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { OnlineStateChip } from '@/components/OnlineStateChip'

import { useLedgerOptions, withOptions } from '@/hooks/useLedgerOptions'

import { sensorKeys } from '@shared/api/queries'
import { toSensorBody } from '@shared/domain/devices'

import type { ColumnsType } from 'antd/es/table'

/** 传感器台账:型号/通讯设备/地块下拉 + 报警阈值双字段 + 告警开关 + 在线状态。 */
export function SensorPage() {
  const { modelOptions, commOptions, plotOptions } = useLedgerOptions({
    models: 'Sensor',
    comms: true,
    plots: true,
  })

  const baseFields = [
    { name: 'code', label: '编号', control: 'text', required: true },
    { name: 'name', label: '名称', control: 'text' },
    {
      name: 'modelId',
      label: '型号',
      control: 'select',
      required: true,
      options: [] as { value: number; label: string }[],
    },
    {
      name: 'commDeviceId',
      label: '通讯设备',
      control: 'select',
      options: [] as { value: number; label: string }[],
    },
    {
      name: 'plotId',
      label: '地块',
      control: 'select',
      options: [] as { value: number; label: string }[],
    },
    { name: 'downLimit', label: '报警下限', control: 'number' },
    { name: 'upLimit', label: '报警上限', control: 'number' },
    { name: 'alertEnabled', label: '启用告警', control: 'switch' },
    { name: 'memo', label: '备注', control: 'textarea' },
  ] as const
  const fields = withOptions(
    withOptions(withOptions(baseFields, 'modelId', modelOptions), 'commDeviceId', commOptions),
    'plotId',
    plotOptions,
  )

  const columns: ColumnsType<SensorRow> = [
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
      title: '报警阈值',
      dataIndex: 'downLimit',
      key: 'downLimit',
      width: 110,
      render: (_, row) =>
        row.downLimit != null || row.upLimit != null
          ? `${row.downLimit ?? ''} ~ ${row.upLimit ?? ''}`
          : '',
    },
    {
      title: '告警',
      dataIndex: 'alertEnabled',
      key: 'alertEnabled',
      width: 70,
      render: (_, row) => (row.alertEnabled ? '激活' : '关闭'),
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
    <CrudListPage<SensorRow>
      queryKey={sensorKeys.all}
      entityLabel="传感器"
      keywordPlaceholder="名称/编号"
      filters={[{ name: 'plotId', label: '地块', options: plotOptions, width: 180 }]}
      api={devicesApi.sensors}
      columns={columns}
      fields={fields}
      perms={{
        add: PERMS.sensor.add,
        edit: PERMS.sensor.edit,
        enable: PERMS.sensor.enable,
        disable: PERMS.sensor.disable,
        delete: PERMS.sensor.delete,
      }}
      deleteLabel={(row) => `传感器「${row.name || row.code}」`}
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
              downLimit: row.downLimit,
              upLimit: row.upLimit,
              alertEnabled: row.alertEnabled,
              portNum: null,
              correctValue: null,
              sortOrder: row.sortOrder,
              memo: row.memo ?? '',
            }
          : {
              code: '',
              name: '',
              modelId: '',
              commDeviceId: '',
              plotId: '',
              downLimit: null,
              upLimit: null,
              alertEnabled: true,
              portNum: null,
              correctValue: null,
              sortOrder: 0,
              memo: '',
            }
      }
      toBody={(values) => toSensorBody(values)}
    />
  )
}
