import { portalKeys } from '@shared/api/queries'
import { formatDate } from '@shared/utils/format'
import { safeAttachmentHref } from '@shared/utils/url'
import { useQuery } from '@tanstack/react-query'
import { Card, Flex, Modal, Tag, Typography } from 'antd'
import { useState } from 'react'

import { portalApi, SUPPLY_CATEGORY_LABELS } from '../../api/portal'

/** 供需详情:纯文本正文(用户内容不注入 HTML)+ 图片组 + 联系卡。 */
export function SupplyDetailView({ id }: { id: string }) {
  const detailId = Number(id)
  const item = useQuery({
    queryKey: portalKeys.supply.detail(detailId),
    queryFn: ({ signal }) => portalApi.supply.detail(detailId, signal),
    enabled: Number.isInteger(detailId) && detailId > 0,
  })
  const [preview, setPreview] = useState<string | null>(null)
  if (!item.data) {
    return (
      <Card style={{ textAlign: 'center' }} styles={{ body: { padding: 48 } }}>
        <Typography.Text type="secondary">
          {item.isError ? '加载失败,请稍后重试' : item.isSuccess ? '信息不存在或已下架' : '加载中…'}
        </Typography.Text>
      </Card>
    )
  }
  const s = item.data
  // 用户提交的图片 URL 直出 img src 前过协议白名单(后端形状校验为主闸,这里兜历史数据)
  const images = (s.images ?? '')
    .split(',')
    .map((x) => safeAttachmentHref(x.trim()))
    .filter((x): x is string => !!x)
  return (
    <Card style={{ maxWidth: 860, margin: '0 auto' }} styles={{ body: { padding: 24 } }}>
      <Flex align="center" gap={8} style={{ marginBottom: 8 }}>
        <Tag color="green">{SUPPLY_CATEGORY_LABELS[s.category]}</Tag>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDate(s.createTime)}
        </Typography.Text>
      </Flex>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        {s.title}
      </Typography.Title>
      <div style={{ whiteSpace: 'pre-line', lineHeight: 1.9, marginBottom: 16, fontSize: 16 }}>
        {s.content}
      </div>
      {images.length > 0 && (
        <Flex wrap="wrap" gap={8} style={{ marginBottom: 16 }}>
          {images.map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setPreview(src)}
              style={{
                padding: 0,
                border: 'none',
                background: 'none',
                cursor: 'zoom-in',
                display: 'inline-flex',
              }}
            >
              {/* 图集缩略图非首屏资源:懒加载 + 异步解码 */}
              <img
                src={src}
                loading="lazy"
                decoding="async"
                style={{
                  height: 120,
                  width: 180,
                  objectFit: 'cover',
                  borderRadius: 8,
                  border: '1px solid #f0f0f0',
                }}
                alt="供需图片"
              />
            </button>
          ))}
        </Flex>
      )}
      <Card size="small" styles={{ body: { padding: 12 } }}>
        <div>
          <Typography.Text>联系人:{s.contactName ?? '发布者'}</Typography.Text>
        </div>
        <div>
          <Typography.Text>联系电话:{s.contactPhone}</Typography.Text>
        </div>
      </Card>
      {preview && (
        <Modal open onCancel={() => setPreview(null)} footer={null} width={1000}>
          <button
            type="button"
            onClick={() => setPreview(null)}
            style={{
              padding: 0,
              border: 'none',
              background: 'none',
              cursor: 'zoom-out',
              display: 'inline-flex',
            }}
          >
            {/* 点击即看的大图不 lazy(须即时呈现),仅异步解码让出主线程 */}
            <img src={preview} decoding="async" style={{ maxWidth: '100%' }} alt="图片预览" />
          </button>
        </Modal>
      )}
    </Card>
  )
}
