import { formatDate } from '@shared/utils/format'
import { useSupplyList } from '@shared/vm/portal'
import { Link, useNavigate } from '@tanstack/react-router'
import { Alert, Button, Card, Empty, Flex, Pagination, Skeleton, Tag, Typography } from 'antd'

import { portalApi, SUPPLY_CATEGORY_LABELS, type SupplyCategory } from '../../api/portal'
import { CATEGORIES } from './constants'

/** 供需列表:分类页签 + 分页(取数编排收口在 @shared/vm/portal 的 useSupplyList,R5-3)。 */
export function SupplyListView() {
  const navigate = useNavigate()
  const list = useSupplyList(portalApi.supply)
  const category = list.filters.category || null
  const setCategoryAndCommit = (next: SupplyCategory | null) =>
    list.commit({ category: next ?? '' })

  return (
    <Flex vertical gap={16}>
      <Flex align="center" gap={8} wrap="wrap">
        <Button
          size="small"
          type={category === null ? 'primary' : 'default'}
          onClick={() => setCategoryAndCommit(null)}
        >
          全部
        </Button>
        {CATEGORIES.map(([value, label]) => (
          <Button
            key={value}
            size="small"
            type={category === value ? 'primary' : 'default'}
            onClick={() => setCategoryAndCommit(value)}
          >
            {label}
          </Button>
        ))}
        <Button
          type="primary"
          style={{ marginLeft: 'auto' }}
          onClick={() => void navigate({ to: '/supply/publish' })}
        >
          发布供需
        </Button>
      </Flex>
      {list.isPending ? (
        <Flex vertical gap={12}>
          <Skeleton.Node
            active
            style={{ height: 118, width: '100%' }}
            styles={{ root: { width: '100%' } }}
          />
          <Skeleton.Node
            active
            style={{ height: 118, width: '100%' }}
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
        <Empty description="暂无供需信息" />
      ) : (
        <>
          {/* auto-fill 栅格自适应列数 */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 12,
            }}
          >
            {list.rows.map((s) => (
              <Link
                key={s.id}
                to="/supply/$id"
                params={{ id: String(s.id) }}
                style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
              >
                <Card size="small" styles={{ body: { padding: 16 } }}>
                  <Flex align="center" gap={8} style={{ marginBottom: 4 }}>
                    <Tag color="green">{SUPPLY_CATEGORY_LABELS[s.category]}</Tag>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {formatDate(s.createTime)}
                    </Typography.Text>
                  </Flex>
                  <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
                    {s.title}
                  </Typography.Text>
                  <Typography.Text
                    type="secondary"
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {s.content}
                  </Typography.Text>
                </Card>
              </Link>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <Pagination
              size="small"
              total={list.total}
              pageSize={12}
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
