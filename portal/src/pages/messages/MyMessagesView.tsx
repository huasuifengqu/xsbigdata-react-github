import { apiErrorMessage } from '@shared/api/http'
import { portalKeys } from '@shared/api/queries'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Flex, Input, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { portalApi } from '../../api/portal'
import { usePortalAuth } from '../../stores/auth'
import { MessageList } from './MessageList'

/** 咨询留言:聊天气泡 + 发送(每天 ≤20 条);打开即服务端回执已读。 */
export function MyMessagesView() {
  const queryClient = useQueryClient()
  const messages = useQuery({
    queryKey: portalKeys.myMessages(),
    queryFn: ({ signal }) => portalApi.messages.my(signal),
  })
  const [draft, setDraft] = useState('')
  const bottomRef = useRef<HTMLDivElement | null>(null)

  // 审查修复 M-R5:未读清零以 data 就绪为准(isSuccess 在 invalidate 后的 refetch 窗口
  // 仍为 true,角标会与列表短暂不同步);成功且有数据才算就绪
  useEffect(() => {
    if (messages.data) usePortalAuth.getState().setUnreadMessages(0)
  }, [messages.data])

  useEffect(() => {
    bottomRef.current?.scrollIntoView()
  }, [messages.data?.length])

  const send = useMutation({
    mutationFn: () => portalApi.messages.send(draft.trim()),
    onSuccess: () => {
      setDraft('')
      void queryClient.invalidateQueries({ queryKey: portalKeys.myMessages() })
    },
  })

  return (
    <Card style={{ maxWidth: 720, margin: '0 auto' }} styles={{ body: { padding: 16 } }}>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        咨询留言
      </Typography.Title>
      <div style={{ height: 420, overflowY: 'auto', marginBottom: 12 }}>
        {messages.isError ? (
          <Alert type="error" title="消息加载失败,请稍后重试" />
        ) : (
          <MessageList
            messages={messages.data ?? []}
            loading={messages.isPending}
            emptyText="暂无消息,发送后将在此显示"
            selfLabel="我"
          />
        )}
      </div>
      {send.isError && (
        <Alert
          type="error"
          title={apiErrorMessage(send.error, '发送失败,请稍后再试')}
          style={{ marginBottom: 8 }}
        />
      )}
      <Flex align="flex-start" gap={8}>
        <Input.TextArea
          rows={2}
          maxLength={2000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="输入留言内容(每天最多 20 条)"
          // 移动端键盘回车键语义提示:留言发送走 Ctrl+Enter / 发送按钮,回车仍是换行,
          // 故用 "enter" 而非 "send"(诚实提示,防移动用户误按回车期待发送)
          enterKeyHint="enter"
          onKeyDown={(e) => {
            if (!e.ctrlKey || e.key !== 'Enter' || !draft.trim()) return
            if (send.isPending) return
            void send.mutateAsync()
          }}
        />
        <Button
          type="primary"
          disabled={send.isPending || !draft.trim()}
          onClick={() => void send.mutateAsync()}
        >
          {send.isPending ? '发送中…' : '发送'}
        </Button>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        专家与客服将在 1~3 个工作日内回复
      </Typography.Text>
    </Card>
  )
}
