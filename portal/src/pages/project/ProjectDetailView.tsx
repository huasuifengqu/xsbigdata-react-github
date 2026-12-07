import { portalKeys } from '@shared/api/queries'
import { formatDate } from '@shared/utils/format'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Button, Card, Flex, Typography } from 'antd'
import { useState } from 'react'
import { portalApi } from '../../api/portal'
import { periodText } from './periodText'

/** 项目详情(contentHtml 服务端消毒契约)+ 我要申报入口。 */
export function ProjectDetailView({ id }: { id: string }) {
  const detailId = Number(id)
  const navigate = useNavigate()
  // React Compiler purity:渲染期不得调用 new Date(),挂载时取一次时间快照即可
  const [now] = useState(() => Date.now())
  const item = useQuery({
    queryKey: portalKeys.project(detailId),
    queryFn: ({ signal }) => portalApi.projects.detail(detailId, signal),
    enabled: Number.isInteger(detailId) && detailId > 0,
  })
  const closed = item.data?.endDate
    ? now > new Date(`${item.data.endDate}T23:59:59`).getTime()
    : false
  if (!item.data) {
    return (
      <Card style={{ textAlign: 'center' }} styles={{ body: { padding: 48 } }}>
        <Typography.Text type="secondary">
          {item.isError ? '加载失败,请稍后重试' : item.isSuccess ? '项目不存在或已结束' : '加载中…'}
        </Typography.Text>
      </Card>
    )
  }
  const p = item.data
  // 原文链接只放行 http/https(该字段由管理端录入,防 javascript:/data: 伪协议直出)
  const safeSource = (() => {
    if (!p.sourceUrl) return null
    try {
      return new URL(p.sourceUrl).protocol === 'http:' || new URL(p.sourceUrl).protocol === 'https:'
        ? p.sourceUrl
        : null
    } catch {
      return null
    }
  })()
  return (
    <Card style={{ maxWidth: 860, margin: '0 auto' }} styles={{ body: { padding: 24 } }}>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        {p.title}
      </Typography.Title>
      <Typography.Text
        type="secondary"
        style={{ display: 'block', fontSize: 12, marginBottom: 16 }}
      >
        {p.author ? `发布:${p.author} · ` : ''}发布时间:{formatDate(p.createTime)} · 申报期:
        {periodText(p.startDate, p.endDate)}
      </Typography.Text>
      {/* 服务端已消毒,唯一允许的 HTML 注入点 */}
      <style>{`.rich-content img { max-width: 100%; }`}</style>
      <div
        className="rich-content"
        style={{ lineHeight: 1.9 }}
        dangerouslySetInnerHTML={{ __html: p.contentHtml }}
      />
      {safeSource && (
        <Typography.Text style={{ display: 'block', marginTop: 16 }}>
          原文链接:{' '}
          <a
            href={safeSource}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#2e7d32' }}
          >
            {safeSource}
          </a>
        </Typography.Text>
      )}
      <Flex align="center" justify="space-between" style={{ marginTop: 24 }}>
        <Typography.Text type={closed ? 'secondary' : 'success'}>
          {closed ? '申报已截止' : '申报进行中'}
        </Typography.Text>
        {!closed && (
          <Button
            type="primary"
            onClick={() =>
              void navigate({ to: '/projects/$id/apply', params: { id: String(p.id) } })
            }
          >
            我要申报
          </Button>
        )}
      </Flex>
    </Card>
  )
}
