import { archivesApi } from '@/api/archives'

import { devicesApi, type DvrRow } from '@/api/devices'

import { PERMS } from '@/api/perms'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { baseKeys, deviceModelKeys, dvrKeys } from '@shared/api/queries'

import { useQuery } from '@tanstack/react-query'

import type { ColumnsType } from 'antd/es/table'

/** 硬盘录像机台账:凭据不回显(hasCredential 只读列);password 提交空 = 保持原密码。 */
export function DvrPage() {
  const models = useQuery({
    queryKey: deviceModelKeys.items('Dvr'),
    queryFn: ({ signal }) => devicesApi.deviceModels.items('Dvr', signal),
  })
  const bases = useQuery({
    queryKey: baseKeys.items(),
    queryFn: ({ signal }) => archivesApi.bases.items(signal),
  })

  const modelOptions = (models.data ?? []).map((m) => ({ value: m.id, label: m.name }))
  const baseOptions = (bases.data ?? []).map((b) => ({ value: b.id, label: b.name }))

  const fields = [
    { name: 'name', label: '名称', control: 'text', required: true },
    { name: 'modelId', label: '型号', control: 'select', required: true, options: modelOptions },
    { name: 'domainIp', label: 'IP/域名', control: 'text' },
    { name: 'username', label: '登录名', control: 'text' },
    { name: 'channelCount', label: '通道数', control: 'number', precision: 0, min: 1, max: 64 },
    { name: 'rtspPort', label: 'RTSP 端口', control: 'number', precision: 0, min: 1, max: 65535 },
    { name: 'baseId', label: '所属基地', control: 'select', required: true, options: baseOptions },
  ] as const

  const columns: ColumnsType<DvrRow> = [
    { title: '名称', dataIndex: 'name', key: 'name', width: 130 },
    { title: '型号', dataIndex: 'modelName', key: 'modelName', width: 120 },
    {
      title: 'IP/域名',
      dataIndex: 'domainIp',
      key: 'domainIp',
      width: 130,
      render: (_, row) => row.domainIp ?? '',
    },
    {
      title: '登录名',
      dataIndex: 'username',
      key: 'username',
      width: 100,
      render: (_, row) => row.username ?? '',
    },
    {
      title: '凭据',
      dataIndex: 'hasCredential',
      key: 'hasCredential',
      width: 80,
      render: (_, row) => (row.hasCredential ? '已配置' : '未配置'),
    },
    {
      title: '通道数',
      dataIndex: 'channelCount',
      key: 'channelCount',
      width: 80,
      render: (_, row) => row.channelCount ?? '',
    },
    {
      title: 'RTSP',
      dataIndex: 'rtspPort',
      key: 'rtspPort',
      width: 70,
      render: (_, row) => row.rtspPort ?? '',
    },
    { title: '所属基地', dataIndex: 'baseName', key: 'baseName', width: 110 },
  ]

  return (
    <CrudListPage<DvrRow>
      queryKey={dvrKeys.all}
      entityLabel="录像机"
      keywordPlaceholder="名称"
      filters={[{ name: 'baseId', label: '所属基地', options: baseOptions, width: 180 }]}
      api={devicesApi.dvrs}
      columns={columns}
      fields={fields}
      perms={{
        add: PERMS.dvr.add,
        edit: PERMS.dvr.edit,
        enable: PERMS.dvr.enable,
        disable: PERMS.dvr.disable,
        delete: PERMS.dvr.delete,
      }}
      deleteLabel={(row) => `录像机「${row.name}」`}
      formWidth={600}
      actionWidth={230}
      toForm={(row) =>
        row
          ? {
              name: row.name,
              modelId: row.modelId,
              domainIp: row.domainIp ?? '',
              username: row.username ?? '',
              channelCount: row.channelCount,
              rtspPort: row.rtspPort,
              baseId: row.baseId,
              password: '',
              signalType: '',
              httpPort: null,
              httpsPort: null,
              serverPort: null,
              platType: '',
              initChannelNo: null,
              sortOrder: row.sortOrder,
              memo: row.memo ?? '',
            }
          : {
              name: '',
              modelId: '',
              domainIp: '',
              username: '',
              channelCount: null,
              rtspPort: null,
              baseId: '',
              password: '',
              signalType: '',
              httpPort: null,
              httpsPort: null,
              serverPort: null,
              platType: '',
              initChannelNo: null,
              sortOrder: 0,
              memo: '',
            }
      }
      toBody={(values) => ({ ...values })}
    />
  )
}
