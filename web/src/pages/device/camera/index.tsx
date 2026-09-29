import { devicesApi, type CameraRow } from '@/api/devices'

import { PERMS } from '@/api/perms'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { deviceModelKeys, dvrKeys, plotKeys } from '@shared/api/queries'

import { cameraKeys } from '@shared/api/queries'

import { useQuery } from '@tanstack/react-query'

import type { ColumnsType } from 'antd/es/table'

/** 摄像机台账:录像机下拉 + 拉流地址(监控中心经此播放)。 */
export function CameraPage() {
  const models = useQuery({
    queryKey: deviceModelKeys.items('Camera'),
    queryFn: ({ signal }) => devicesApi.deviceModels.items('Camera', signal),
  })
  const dvrs = useQuery({
    queryKey: dvrKeys.items(),
    queryFn: ({ signal }) => devicesApi.dvrs.items(signal),
  })
  const plots = useQuery({
    queryKey: plotKeys.items(),
    queryFn: ({ signal }) => devicesApi.plots.items(signal),
  })

  const modelOptions = (models.data ?? []).map((m) => ({ value: m.id, label: m.name }))
  const dvrOptions = (dvrs.data ?? []).map((d) => ({ value: d.id, label: d.name }))
  const plotOptions = (plots.data ?? []).map((p) => ({ value: p.id, label: p.name }))

  const fields = [
    { name: 'name', label: '名称', control: 'text', required: true },
    { name: 'modelId', label: '型号', control: 'select', required: true, options: modelOptions },
    { name: 'dvrId', label: '录像机', control: 'select', options: dvrOptions },
    { name: 'channelNo', label: '通道', control: 'number', precision: 0 },
    { name: 'deviceNumber', label: '设备号', control: 'text' },
    { name: 'plotId', label: '地块', control: 'select', options: plotOptions },
    {
      name: 'videoUrl',
      label: '拉流地址',
      control: 'textarea',
      placeholder: 'rtsp:// 等地址,可空',
    },
  ] as const

  const columns: ColumnsType<CameraRow> = [
    { title: '名称', dataIndex: 'name', key: 'name', width: 130 },
    { title: '型号', dataIndex: 'modelName', key: 'modelName', width: 120 },
    {
      title: '录像机',
      dataIndex: 'dvrName',
      key: 'dvrName',
      width: 120,
      render: (_, row) => row.dvrName ?? '',
    },
    {
      title: '通道',
      dataIndex: 'channelNo',
      key: 'channelNo',
      width: 70,
      render: (_, row) => row.channelNo ?? '',
    },
    {
      title: '设备号',
      dataIndex: 'deviceNumber',
      key: 'deviceNumber',
      width: 110,
      render: (_, row) => row.deviceNumber ?? '',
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
      title: '拉流地址',
      dataIndex: 'videoUrl',
      key: 'videoUrl',
      width: 140,
      render: (_, row) => row.videoUrl ?? '',
    },
  ]

  return (
    <CrudListPage<CameraRow>
      queryKey={cameraKeys.all}
      entityLabel="摄像机"
      keywordPlaceholder="名称/设备号"
      filters={[{ name: 'plotId', label: '地块', options: plotOptions, width: 180 }]}
      api={devicesApi.cameras}
      columns={columns}
      fields={fields}
      perms={{
        add: PERMS.camera.add,
        edit: PERMS.camera.edit,
        enable: PERMS.camera.enable,
        disable: PERMS.camera.disable,
        delete: PERMS.camera.delete,
      }}
      deleteLabel={(row) => `摄像机「${row.name}」`}
      formWidth={560}
      actionWidth={230}
      toForm={(row) =>
        row
          ? {
              name: row.name,
              modelId: row.modelId,
              dvrId: row.dvrId ?? '',
              channelNo: row.channelNo,
              deviceNumber: row.deviceNumber ?? '',
              plotId: row.plotId ?? '',
              videoUrl: row.videoUrl ?? '',
              sortOrder: row.sortOrder,
              memo: row.memo ?? '',
            }
          : {
              name: '',
              modelId: '',
              dvrId: '',
              channelNo: null,
              deviceNumber: '',
              plotId: '',
              videoUrl: '',
              sortOrder: 0,
              memo: '',
            }
      }
      toBody={(values) => ({ ...values })}
    />
  )
}
