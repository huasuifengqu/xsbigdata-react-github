import { PERMS } from '@/api/perms'

import { portalAdminApi, type PortalMessageRow, type PortalThreadRow } from '@/api/portalAdmin'

import { Can } from '@/components/Can'

import { apiErrorMessage } from '@shared/api/http'

import { portalAdminKeys } from '@shared/api/queries'

import { formatShortDateTime } from '@shared/utils/format'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Flex,
  Input,
  Skeleton,
  Typography,
  theme,
} from 'antd'
import { useEffect, useRef, useState } from 'react'

/**
 * 留言处理:双栏 IM 布局(左线程 + 右消息流)。
 * 打开线程即服务端回执已读(本地 unread 清零);回复后重拉线程并滚底。
 */
export function PortalMessagePage() {
  const { token } = theme.useToken()
  const queryClient = useQueryClient()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const threads = useQuery({
    queryKey: portalAdminKeys.messageThreads(unreadOnly),
    queryFn: ({ signal }) => portalAdminApi.messages.threads(unreadOnly, signal),
  })
  const [active, setActive] = useState<PortalThreadRow | null>(null)
  const [draft, setDraft] = useState('')

  const messages = useQuery({
    queryKey: portalAdminKeys.messages(active?.userId),
    queryFn: ({ signal }) => portalAdminApi.messages.list(active!.userId, signal),
    enabled: !!active,
  })

  const openThread = (t: PortalThreadRow) => {
    // 打开即服务端回执已读(GET 副作用);本地展示未读清零由渲染期推导承担
    setActive(t)
    void queryClient.invalidateQueries({ queryKey: portalAdminKeys.messages(t.userId) })
  }

  const reply = useMutation({
    mutationFn: () => portalAdminApi.messages.reply(active!.userId, draft.trim()),
    onSuccess: () => {
      setDraft('')
      void queryClient.invalidateQueries({ queryKey: portalAdminKeys.messages(active?.userId) })
      void queryClient.invalidateQueries({ queryKey: portalAdminKeys.messageThreads() })
    },
  })

  return (
    <Can permission={PERMS.portalMessage.manage}>
      <Flex gap={16} align="stretch">
        {/* 左:线程列表 */}
        <Card size="small" style={{ width: 288, flexShrink: 0 }}>
          <Checkbox checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)}>
            只看未读
          </Checkbox>
          <Flex vertical gap={4} style={{ marginTop: 8 }}>
            {threads.isPending ? (
              <Flex vertical gap={8}>
                <Skeleton active title={false} paragraph={{ rows: 2 }} />
                <Skeleton active title={false} paragraph={{ rows: 2 }} />
                <Skeleton active title={false} paragraph={{ rows: 2 }} />
              </Flex>
            ) : (threads.data ?? []).length === 0 ? (
              <Typography.Text type="secondary" style={{ padding: 16 }}>
                暂无留言
              </Typography.Text>
            ) : (
              (threads.data ?? []).map((t) => {
                const displayUnread = active?.userId === t.userId ? 0 : t.unread
                return (
                  // 语义按钮条目(类负责剥 UA 按钮外观并保留键盘焦点环,见 global.css):
                  // 块级布局由 display/width 保持,键盘可达性由原生 button 承担
                  <button
                    key={t.userId}
                    type="button"
                    className="semantic-card-button"
                    onClick={() => openThread(t)}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      padding: 8,
                      cursor: 'pointer',
                      border: `1px solid ${token.colorBorderSecondary}`,
                      borderRadius: token.borderRadius,
                      background:
                        active?.userId === t.userId ? token.colorFillSecondary : undefined,
                    }}
                  >
                    <Flex align="center" gap={8}>
                      <span
                        style={{
                          flexGrow: 1,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {t.customerName ?? t.loginName}
                      </span>
                      {displayUnread > 0 && <Badge count={displayUnread} />}
                    </Flex>
                    <div
                      style={{
                        marginTop: 2,
                        maxWidth: 240,
                        fontSize: 12,
                        color: token.colorTextSecondary,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {t.lastContent}
                    </div>
                  </button>
                )
              })
            )}
          </Flex>
        </Card>

        {/* 右:消息区 */}
        <Card size="small" style={{ flexGrow: 1, minWidth: 0 }}>
          {!active ? (
            <Typography.Text
              type="secondary"
              style={{ display: 'block', textAlign: 'center', paddingTop: 64 }}
            >
              选择左侧咨询人查看会话
            </Typography.Text>
          ) : (
            <Flex vertical gap={12}>
              <div style={{ height: 420, overflowY: 'auto' }}>
                <MessageList messages={messages.data ?? []} />
              </div>
              {reply.isError && <Alert type="error" title={apiErrorMessage(reply.error)} />}
              <Flex gap={8} align="flex-start">
                <Input.TextArea
                  size="small"
                  rows={2}
                  maxLength={2000}
                  style={{ flex: 1 }}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="回复该咨询人(门户端将显示未读提示)"
                />
                <Button
                  type="primary"
                  loading={reply.isPending}
                  disabled={!draft.trim()}
                  onClick={() => void reply.mutateAsync()}
                >
                  回复
                </Button>
              </Flex>
            </Flex>
          )}
        </Card>
      </Flex>
    </Can>
  )
}

function MessageList({ messages }: { messages: PortalMessageRow[] }) {
  const { token } = theme.useToken()
  const bottomRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    bottomRef.current?.scrollIntoView()
  }, [messages.length])
  return (
    <Flex vertical gap={8}>
      {messages.map((m) => {
        const staff = m.sender !== 0
        return (
          <Flex key={m.id} vertical align={staff ? 'flex-end' : 'flex-start'}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {staff ? (m.senderName ?? '客服') : '咨询人'} · {formatShortDateTime(m.createTime)}
            </Typography.Text>
            <div
              style={{
                padding: '8px 12px',
                maxWidth: '72%',
                background: staff ? token.colorPrimary : token.colorBgContainer,
                color: staff ? '#fff' : token.colorText,
                border: staff ? 'none' : `1px solid ${token.colorBorderSecondary}`,
                borderRadius: token.borderRadius,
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
