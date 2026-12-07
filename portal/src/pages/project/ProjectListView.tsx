import type { PublicityListItem } from '@shared/api/contracts/guards/portal.guards'
import { portalKeys } from '@shared/api/queries'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { Link } from '@tanstack/react-router'
import { Alert, Button, Card, Empty, Flex, Pagination, Skeleton, Typography } from 'antd'
import { portalApi } from '../../api/portal'
import { periodText } from './periodText'

/** 项目申报列表(进行中)。 */
export function ProjectListView() {
  const list = usePagedQuery<PublicityListItem, Record<string, never>>({
    queryKey: portalKeys.projects.all,
    initialFilters: {},
    fetch: (q, signal) => portalApi.projects.list({ page: q.page, pageSize: q.pageSize }, signal),
  })
  return (
    <Flex vertical gap={16}>
      <Typography.Title level={4} style={{ margin: 0 }}>
        项目申报
      </Typography.Title>
      {list.isPending ? (
        <Flex vertical gap={12}>
          <Skeleton.Node
            active
            style={{ height: 96, width: '100%' }}
            styles={{ root: { width: '100%' } }}
          />
          <Skeleton.Node
            active
            style={{ height: 96, width: '100%' }}
            styles={{ root: { width: '100%' } }}
          />
        </Flex>
      ) : list.isError ? (
        <Alert
          type="error"
          title="列表加载失败,请稍后重试"
          action={
            <Button size="small" onClick={() => void list.refetch()}>
              重试
            </Button>
          }
        />
      ) : list.rows.length === 0 ? (
        <Empty description="暂无申报事项" />
      ) : (
        <>
          {list.rows.map((p) => (
            <Link
              key={p.id}
              to="/projects/$id"
              params={{ id: String(p.id) }}
              style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
            >
              <Card size="small" styles={{ body: { padding: 16 } }}>
                <Flex align="center" gap={8}>
                  <Typography.Text strong style={{ fontSize: 16, flex: 1, minWidth: 0 }}>
                    {p.title}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
                    申报期:{periodText(p.startDate, p.endDate)}
                  </Typography.Text>
                </Flex>
                {p.digest && (
                  <Typography.Text
                    type="secondary"
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {p.digest}
                  </Typography.Text>
                )}
              </Card>
            </Link>
          ))}
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <Pagination
              size="small"
              total={list.total}
              pageSize={10}
              current={list.page}
              onChange={(p) => list.setPage(p)}
              showSizeChanger={false}
            />
          </div>
        </>
      )}
    </Flex>
  )
}
