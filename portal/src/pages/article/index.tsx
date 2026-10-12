import { portalKeys } from '@shared/api/queries'
import { formatDate } from '@shared/utils/format'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation } from '@tanstack/react-router'
import { Alert, Button, Card, Empty, Flex, Pagination, Skeleton, Typography } from 'antd'
import { useState } from 'react'
import { portalApi } from '../../api/portal'

const PAGE_SIZE = 15

/** 资讯/政策共用列表(/news、/policy 按 path 区分栏目,复用实例)。 */
export function ArticleListView() {
  const location = useLocation()
  const slug = location.pathname === '/policy' ? 'policy' : 'news'
  const title = slug === 'policy' ? '政策服务' : '资讯动态'

  const [page, setPage] = useState(1)
  const articles = useQuery({
    queryKey: portalKeys.articles.list(slug, page, PAGE_SIZE),
    queryFn: ({ signal }) =>
      portalApi.content.articles({ category: slug, page, pageSize: PAGE_SIZE }, signal),
  })

  return (
    <Card styles={{ body: { padding: 16 } }}>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        {title}
      </Typography.Title>
      {articles.isPending ? (
        <Flex vertical gap={12}>
          <Skeleton.Node
            active
            style={{ height: 22, width: '100%' }}
            styles={{ root: { width: '100%' } }}
          />
          <Skeleton.Node
            active
            style={{ height: 22, width: '100%' }}
            styles={{ root: { width: '100%' } }}
          />
          <Skeleton.Node
            active
            style={{ height: 22, width: '100%' }}
            styles={{ root: { width: '100%' } }}
          />
        </Flex>
      ) : articles.isError ? (
        <Alert
          type="error"
          title="列表加载失败,请稍后重试"
          action={
            <Button size="small" onClick={() => void articles.refetch()}>
              重试
            </Button>
          }
        />
      ) : (articles.data?.items ?? []).length === 0 ? (
        <Empty description="暂无内容" />
      ) : (
        <Flex vertical gap={8}>
          {(articles.data?.items ?? []).map((a) => (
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
                · {a.title}
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
                {formatDate(a.publishedAt)}
              </Typography.Text>
            </Link>
          ))}
        </Flex>
      )}
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
        <Pagination
          size="small"
          total={articles.data?.total ?? 0}
          pageSize={PAGE_SIZE}
          current={page}
          onChange={(p) => setPage(p)}
          showSizeChanger={false}
        />
      </div>
    </Card>
  )
}

/** 文章详情:contentHtml 经服务端 PortalHtmlSanitizer 消毒后才注入渲染。 */
export function ArticleDetailView({ id }: { id: string }) {
  const articleId = Number(id)
  const article = useQuery({
    queryKey: portalKeys.article(articleId),
    queryFn: ({ signal }) => portalApi.content.article(articleId, signal),
    enabled: Number.isInteger(articleId) && articleId > 0,
  })

  if (!Number.isInteger(articleId) || articleId <= 0 || (article.isSuccess && !article.data)) {
    return (
      <Card styles={{ body: { padding: 16 } }}>
        <div style={{ textAlign: 'center', padding: '48px 0' }}>
          <Typography.Text style={{ fontSize: 16, display: 'block', marginBottom: 8 }}>
            内容不存在或已下线
          </Typography.Text>
          <Typography.Text type="secondary">
            <Link to="/">返回首页</Link>
          </Typography.Text>
        </div>
      </Card>
    )
  }
  return (
    <Card styles={{ body: { padding: 16 } }}>
      {article.isError ? (
        <Typography.Text type="secondary">加载失败,请稍后重试</Typography.Text>
      ) : article.data ? (
        <>
          <Typography.Title level={4} style={{ marginTop: 0 }}>
            {article.data.title}
          </Typography.Title>
          <Typography.Text
            type="secondary"
            style={{ display: 'block', fontSize: 12, marginBottom: 16 }}
          >
            {formatDate(article.data.publishedAt)}
            {article.data.source ? ` · 来源:${article.data.source}` : ''}
          </Typography.Text>
          {/* 服务端已消毒(Ganss.Xss 白名单),此处为唯一允许的 HTML 注入点 */}
          <style>{`.article-content img { max-width: 100%; } .article-content a { color: #2e7d32; }`}</style>
          <div
            className="article-content"
            style={{ lineHeight: 1.9 }}
            dangerouslySetInnerHTML={{ __html: article.data.contentHtml }}
          />
        </>
      ) : (
        <Typography.Text type="secondary">加载中…</Typography.Text>
      )}
    </Card>
  )
}
