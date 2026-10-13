import { portalKeys } from '@shared/api/queries'
import type { PagedResult } from '@shared/api/types'
import { formatRelativeTime } from '@shared/utils/format'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Button, Card, Flex, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { portalApi, type ArticleListItem } from '../../api/portal'

const STAT_ITEMS: { key: string; label: string }[] = [
  { key: 'users', label: '注册用户' },
  { key: 'policies', label: '惠企政策' },
  { key: 'projects', label: '申报事项' },
  { key: 'supplies', label: '资源供需' },
  { key: 'articles', label: '知识发布' },
  { key: 'experts', label: '入驻专家' },
  { key: 'messages', label: '咨询问题' },
]

/** 首页:轮播(本地占位图)+ 统计条 + 资讯/政策双栏 + 申报中心 + 供需对接。 */
export function HomePage() {
  const navigate = useNavigate()
  const [heroIndex, setHeroIndex] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setHeroIndex((n) => (n + 1) % 2), 5000)
    return () => window.clearInterval(timer)
  }, [])
  const stats = useQuery({
    queryKey: portalKeys.stats(),
    queryFn: ({ signal }) => portalApi.content.statistics(signal),
  })
  const news = useQuery({
    queryKey: portalKeys.articles.list('news', 1, 8),
    queryFn: ({ signal }) =>
      portalApi.content.articles({ category: 'news', page: 1, pageSize: 8 }, signal),
  })
  const policy = useQuery({
    queryKey: portalKeys.articles.list('policy', 1, 8),
    queryFn: ({ signal }) =>
      portalApi.content.articles({ category: 'policy', page: 1, pageSize: 8 }, signal),
  })
  const applying = useQuery({
    queryKey: portalKeys.projects.home('active'),
    queryFn: ({ signal }) =>
      portalApi.projects.list({ page: 1, pageSize: 5, scope: 'active' }, signal),
  })
  const publicity = useQuery({
    queryKey: portalKeys.projects.home('all'),
    queryFn: ({ signal }) =>
      portalApi.projects.list({ page: 1, pageSize: 5, scope: 'all' }, signal),
  })
  const supply = useQuery({
    queryKey: portalKeys.supply.home(),
    queryFn: ({ signal }) => portalApi.supply.list({ page: 1, pageSize: 5 }, signal),
  })

  const [projectTab, setProjectTab] = useState<'apply' | 'publicity'>('apply')
  const projects = projectTab === 'apply' ? applying : publicity

  return (
    <Flex vertical gap={24}>
      {/* 轮播(本地静态图;5s 自动切换) */}
      <div style={{ position: 'relative', height: 280, borderRadius: 8, overflow: 'hidden' }}>
        {['/img/home/lunbo1.avif', '/img/home/lunbo2.avif'].map((src, i) => (
          <img
            key={src}
            src={src}
            alt={`轮播图 ${i + 1}`}
            // 首图是首屏 LCP 候选(React 19 fetchPriority 抬升加载优先级);
            // 次图 5s 后透明度轮换、须提前就绪,不 lazy(lazy 对视口内元素本就无效果)
            {...(i === 0 ? { fetchPriority: 'high' as const } : {})}
            decoding="async"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              opacity: heroIndex === i ? 1 : 0,
              transition: 'opacity 0.8s ease',
            }}
          />
        ))}
      </div>

      {/* 统计条(后端未下发的键隐藏);auto-fill 栅格自适应列数 */}
      {Object.keys(stats.data ?? {}).length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
            gap: 12,
          }}
        >
          {Object.entries(stats.data ?? {})
            .filter(([key]) => STAT_ITEMS.some((s) => s.key === key))
            .map(([key, value]) => {
              const meta = STAT_ITEMS.find((s) => s.key === key)!
              return (
                <Card key={key} size="small" style={{ textAlign: 'center' }}>
                  <Typography.Title level={4} style={{ color: '#2e7d32', margin: 0 }}>
                    {value}
                  </Typography.Title>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {meta.label}
                  </Typography.Text>
                </Card>
              )
            })}
        </div>
      )}

      {/* 资讯/政策双栏 */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
          gap: 16,
        }}
      >
        <ArticleColumn title="资讯动态" query={news} />
        <ArticleColumn title="政策服务" query={policy} />
      </div>

      {/* 申报中心 */}
      <Card styles={{ body: { padding: 16 } }}>
        <Flex align="center" gap={8} style={{ marginBottom: 12 }}>
          <Typography.Text strong style={{ fontSize: 16, flex: 1 }}>
            申报中心
          </Typography.Text>
          <Button
            size="small"
            type={projectTab === 'apply' ? 'primary' : 'text'}
            onClick={() => setProjectTab('apply')}
          >
            项目申报(进行中)
          </Button>
          <Button
            size="small"
            type={projectTab === 'publicity' ? 'primary' : 'text'}
            onClick={() => setProjectTab('publicity')}
          >
            项目公示(全部)
          </Button>
        </Flex>
        {projects.isPending ? (
          <Typography.Text type="secondary">加载中…</Typography.Text>
        ) : projects.isError ? (
          <Typography.Text type="secondary">加载失败,请稍后重试</Typography.Text>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
              gap: 12,
            }}
          >
            {(projects.data?.items ?? []).map((p) => (
              <Link
                key={p.id}
                to="/projects/$id"
                params={{ id: String(p.id) }}
                style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
              >
                <Card size="small" styles={{ body: { padding: 0 } }}>
                  <div
                    style={{
                      height: 118,
                      background: '#f5f5f5',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {p.coverImage ? '封面' : '暂无封面'}
                    </Typography.Text>
                  </div>
                  <Typography.Text
                    style={{
                      display: 'block',
                      padding: 8,
                      overflow: 'hidden',
                      whiteSpace: 'nowrap',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {p.title}
                  </Typography.Text>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </Card>

      {/* 供需对接 */}
      <Card styles={{ body: { padding: 16 } }}>
        <Flex align="center" style={{ marginBottom: 12 }}>
          <Typography.Text strong style={{ fontSize: 16, flex: 1 }}>
            供需对接
          </Typography.Text>
          <Button size="small" onClick={() => void navigate({ to: '/supply' })}>
            更多
          </Button>
        </Flex>
        {supply.isPending ? (
          <Typography.Text type="secondary">加载中…</Typography.Text>
        ) : supply.isError ? (
          <Typography.Text type="secondary">加载失败,请稍后重试</Typography.Text>
        ) : (
          <Flex vertical gap={4}>
            {(supply.data?.items ?? []).map((s) => (
              <Link
                key={s.id}
                to="/supply/$id"
                params={{ id: String(s.id) }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textDecoration: 'none',
                  color: 'inherit',
                  minWidth: 0,
                }}
              >
                <Typography.Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {s.title}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
                  {formatRelativeTime(s.createTime)}
                </Typography.Text>
              </Link>
            ))}
          </Flex>
        )}
      </Card>
    </Flex>
  )
}

function ArticleColumn({
  title,
  query,
}: {
  title: string
  query: UseQueryResult<PagedResult<ArticleListItem>, Error>
}) {
  return (
    <Card styles={{ body: { padding: 16 } }}>
      <Flex align="center" style={{ marginBottom: 8 }}>
        <Typography.Text strong style={{ fontSize: 16, flex: 1 }}>
          {title}
        </Typography.Text>
      </Flex>
      {query.isPending ? (
        <Typography.Text type="secondary">加载中…</Typography.Text>
      ) : query.isError ? (
        <Typography.Text type="secondary">加载失败,请稍后重试</Typography.Text>
      ) : (
        <>
          <Flex vertical gap={4}>
            {(query.data?.items ?? []).map((a: ArticleListItem) => (
              <Link
                key={a.id}
                to="/article/$id"
                params={{ id: String(a.id) }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textDecoration: 'none',
                  color: 'inherit',
                  minWidth: 0,
                }}
              >
                <Typography.Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {a.title}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
                  {formatRelativeTime(a.publishedAt)}
                </Typography.Text>
              </Link>
            ))}
          </Flex>
          {(query.data?.items ?? []).length === 0 && (
            <Typography.Text type="secondary">暂无内容</Typography.Text>
          )}
        </>
      )}
    </Card>
  )
}
