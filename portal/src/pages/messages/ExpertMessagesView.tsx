import { apiErrorMessage } from '@shared/api/http'
import { portalKeys } from '@shared/api/queries'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Badge, Button, Card, Flex, Input, Skeleton, Typography } from 'antd'
import { useState } from 'react'
import { portalApi } from '../../api/portal'
import { MessageList } from './MessageList'

/** 咨询回复(专家专用):线程队列 + 会话区。 */
export function ExpertMessagesView() {
  const queryClient = useQueryClient()
  const threads = useQuery({
    queryKey: portalKeys.expertThreads(),
    queryFn: ({ signal }) => portalApi.messages.expertThreads(signal),
  })
  const [activeUser, setActiveUser] = useState<number | null>(null)
  const thread = useQuery({
    // activeUser 含 null 未选中态,expertThread(userId: number) 工厂参数不收 null——保持字面量(R2-3)
    queryKey: portalKeys.expertThread(activeUser),
    queryFn: ({ signal }) => portalApi.messages.expertThread(activeUser!, signal),
    enabled: activeUser != null,
  })
  const [draft, setDraft] = useState('')
  const reply = useMutation({
    // 审查修复 M-R4:mutation 无 enabled 概念,mutationFn 内判空兜底,对齐上方 thread
    // query 的 enabled 守卫口径(回复控件仅在选中会话后渲染,此处属纵深防御)
    mutationFn: () => {
      if (activeUser == null) throw new Error('未选择咨询人')
      return portalApi.messages.expertReply(activeUser, draft.trim())
    },
    onSuccess: () => {
      setDraft('')
      // 同上:activeUser 含 null,工厂参数不收 null——保持字面量(R2-3)
      void queryClient.invalidateQueries({ queryKey: portalKeys.expertThread(activeUser) })
      void queryClient.invalidateQueries({ queryKey: portalKeys.expertThreads() })
    },
  })

  return (
    <Flex gap={16} style={{ maxWidth: 900, margin: '0 auto' }}>
      <Card size="small" style={{ width: 288, flexShrink: 0 }} styles={{ body: { padding: 8 } }}>
        <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
          咨询队列
        </Typography.Text>
        {threads.isPending ? (
          <Flex vertical gap={8}>
            <Skeleton.Node
              active
              style={{ height: 44, width: '100%' }}
              styles={{ root: { width: '100%' } }}
            />
            <Skeleton.Node
              active
              style={{ height: 44, width: '100%' }}
              styles={{ root: { width: '100%' } }}
            />
          </Flex>
        ) : threads.isError ? (
          <Alert type="error" title="咨询列表加载失败,请稍后重试" />
        ) : (
          <Flex vertical gap={4}>
            {(threads.data ?? []).map((t) => (
              // 语义元素收口:原生 button 自带 role/tabIndex/Enter-Space 激活,免手写键盘等价
              <button
                key={t.userId}
                type="button"
                style={{
                  width: '100%',
                  padding: 8,
                  cursor: 'pointer',
                  border: '1px solid #f0f0f0',
                  borderRadius: 4,
                  textAlign: 'left',
                  background: activeUser === t.userId ? '#f5f5f5' : '#fff',
                  font: 'inherit',
                }}
                onClick={() => setActiveUser(t.userId)}
              >
                <Flex align="center" gap={8}>
                  <Typography.Text
                    style={{
                      flex: 1,
                      minWidth: 0,
                      overflow: 'hidden',
                      whiteSpace: 'nowrap',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {t.userName ?? `用户${t.userId}`}
                  </Typography.Text>
                  {t.unreadCount > 0 && <Badge count={t.unreadCount} size="small" />}
                </Flex>
                <Typography.Text
                  type="secondary"
                  style={{
                    display: 'block',
                    fontSize: 12,
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {t.lastContent}
                </Typography.Text>
              </button>
            ))}
            {(threads.data ?? []).length === 0 && (
              <Typography.Text type="secondary">暂无咨询</Typography.Text>
            )}
          </Flex>
        )}
      </Card>
      <Card size="small" style={{ flex: 1, minWidth: 0 }} styles={{ body: { padding: 16 } }}>
        {!activeUser ? (
          <Typography.Text
            type="secondary"
            style={{ display: 'block', textAlign: 'center', paddingTop: 64 }}
          >
            选择左侧咨询人查看会话
          </Typography.Text>
        ) : (
          <Flex vertical gap={12}>
            <div style={{ height: 360, overflowY: 'auto' }}>
              {thread.isError ? (
                <Alert type="error" title="会话加载失败,请稍后重试" />
              ) : (
                <MessageList
                  messages={thread.data ?? []}
                  loading={thread.isPending}
                  selfLabel="咨询人"
                />
              )}
            </div>
            {reply.isError && (
              <Alert
                type="error"
                title={apiErrorMessage(reply.error, '回复失败,请稍后再试')}
                style={{ marginBottom: 8 }}
              />
            )}
            <Flex align="flex-start" gap={8}>
              <Input.TextArea
                rows={2}
                maxLength={2000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (!e.ctrlKey || e.key !== 'Enter' || !draft.trim()) return
                  if (reply.isPending) return
                  void reply.mutateAsync()
                }}
              />
              <Button
                type="primary"
                disabled={reply.isPending || !draft.trim()}
                onClick={() => void reply.mutateAsync()}
              >
                回复
              </Button>
            </Flex>
          </Flex>
        )}
      </Card>
    </Flex>
  )
}
