import { screenApi } from '@/api/screen'
import { QueryFailure } from '@/components/QueryFailure'
import { screenKeys } from '@shared/api/queries'
import { formatDateTime } from '@shared/utils/format'
import { useQuery } from '@tanstack/react-query'
import { Alert, Flex, Modal, Table, Typography } from 'antd'

export function ValveStatusDialog({
  deviceId,
  name,
  onClose,
}: {
  deviceId: number
  name: string
  onClose: () => void
}) {
  const state = useQuery({
    queryKey: screenKeys.valve(deviceId),
    queryFn: ({ signal }) => screenApi.industryScreen.valve(deviceId, signal),
    refetchInterval: 5000,
  })
  const history = useQuery({
    queryKey: screenKeys.valveCommands(deviceId),
    queryFn: ({ signal }) => screenApi.industryScreen.valveCommands(deviceId, signal),
    refetchInterval: 10000,
  })

  return (
    <Modal open title={`${name} · 阀门状态与历史`} footer={null} onCancel={onClose} width={720}>
      <Flex vertical gap={12}>
        {state.isError ? (
          <QueryFailure
            title="阀门状态加载失败"
            retry={() => void state.refetch()}
            retrying={state.isFetching}
          />
        ) : state.isPending ? (
          <Typography.Text role="status">阀门状态加载中…</Typography.Text>
        ) : state.data?.pending ? (
          <Alert
            type={state.data.state === 'unverified' ? 'warning' : 'info'}
            title={`命令 ${state.data.activeCommandId} · ${state.data.stateLabel}`}
            description={state.data.holdReason}
          />
        ) : (
          <Typography.Text type="secondary">
            {state.data ? '当前没有待处理命令' : '暂无阀门状态'}
          </Typography.Text>
        )}
        {history.isError ? (
          <QueryFailure
            title="阀门命令历史加载失败"
            retry={() => void history.refetch()}
            retrying={history.isFetching}
          />
        ) : (
          <Table
            rowKey="id"
            size="small"
            pagination={false}
            loading={history.isPending}
            dataSource={history.data ?? []}
            locale={{ emptyText: history.isPending ? '加载中…' : '暂无命令记录' }}
            columns={[
              { title: '命令编号', dataIndex: 'id' },
              { title: '指令', dataIndex: 'actOrder' },
              { title: '状态', dataIndex: 'stateLabel' },
              { title: '提交时间', render: (_, row) => formatDateTime(row.createTime) },
            ]}
          />
        )}
      </Flex>
    </Modal>
  )
}
