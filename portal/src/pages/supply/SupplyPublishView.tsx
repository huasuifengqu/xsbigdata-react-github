import { portalKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Typography } from 'antd'

import { portalApi } from '../../api/portal'
import { SupplyForm } from './SupplyForm'

/** 发布/修改一体表单(带 id 即修改;图片经上传接口取能力 URL)。 */
export function SupplyPublishView({ id }: { id?: string }) {
  const editId = id ? Number(id) : undefined
  const detail = useQuery({
    // detail 段与"我的供需"列表(list 段)隔离,避免分页数字与详情 id 撞缓存
    queryKey: portalKeys.mySupply.detail(editId),
    queryFn: ({ signal }) => portalApi.supply.myDetail(editId!, signal),
    enabled: editId != null,
  })
  // 外件等待详情(修改模式);就绪后以 key 重挂表单内件,初始值即回填
  if (editId != null) {
    return (
      <Card style={{ maxWidth: 720, margin: '0 auto' }} styles={{ body: { padding: 24 } }}>
        <Typography.Title level={4} style={{ marginTop: 0 }}>
          修改供需
        </Typography.Title>
        {detail.isError ? (
          <Alert
            type="error"
            title="信息加载失败,请稍后重试"
            action={
              <Button size="small" onClick={() => void detail.refetch()}>
                重试
              </Button>
            }
            style={{ marginBottom: 16 }}
          />
        ) : detail.data ? (
          <SupplyForm key={detail.data.id} initial={detail.data} />
        ) : (
          <Typography.Text type="secondary">加载中…</Typography.Text>
        )}
      </Card>
    )
  }
  return <SupplyForm />
}
