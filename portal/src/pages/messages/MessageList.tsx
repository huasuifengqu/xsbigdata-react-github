import { formatRelativeTime } from '@shared/utils/format'
import { Flex, Skeleton, Typography } from 'antd'
import { useEffect, useRef } from 'react'
import type { MessageItem } from '../../api/portal'

export function MessageList({
  messages,
  loading,
  emptyText,
  selfLabel = '我',
}: {
  messages: MessageItem[]
  loading?: boolean
  /** 正常取数但会话为空时的占位文案(缺省不渲染空态)。 */
  emptyText?: string
  selfLabel?: string
}) {
  const bottomRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    bottomRef.current?.scrollIntoView()
  }, [messages.length])
  if (loading) {
    return (
      <Flex vertical gap={8}>
        <Skeleton.Node
          active
          style={{ height: 40, width: '100%' }}
          styles={{ root: { width: '100%' } }}
        />
        <Skeleton.Node
          active
          style={{ height: 40, width: '100%' }}
          styles={{ root: { width: '100%' } }}
        />
      </Flex>
    )
  }
  if (messages.length === 0 && emptyText) {
    return <Typography.Text type="secondary">{emptyText}</Typography.Text>
  }
  return (
    <Flex vertical gap={8}>
      {messages.map((m) => {
        const mine = m.sender === 'User'
        return (
          <Flex key={m.id} vertical align={mine ? 'flex-end' : 'flex-start'}>
            {/* 消息时间用相对时间(刚刚/5分钟前/…),超 7 天的旧消息由分档自动回落日期定式 */}
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {mine ? selfLabel : (m.senderName ?? '客服')} · {formatRelativeTime(m.createTime)}
            </Typography.Text>
            <div
              style={{
                padding: '8px 12px',
                maxWidth: '72%',
                background: mine ? '#2e7d32' : '#fff',
                color: mine ? '#fff' : 'rgba(0, 0, 0, 0.88)',
                border: mine ? 'none' : '1px solid #f0f0f0',
                borderRadius: 4,
              }}
            >
              <div style={{ whiteSpace: 'pre-line' }}>{m.content}</div>
            </div>
          </Flex>
        )
      })}
      <div ref={bottomRef} />
    </Flex>
  )
}
