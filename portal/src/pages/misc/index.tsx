import { apiErrorMessage } from '@shared/api/http'
import { portalKeys } from '@shared/api/queries'
import { formatRelativeTime } from '@shared/utils/format'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Alert, Badge, Button, Card, Flex, Input, Skeleton, Space, Tag, Typography } from 'antd'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { portalApi, type MessageItem, type PortalProfile } from '../../api/portal'
import { PasswordPolicyHint } from '../../components/PasswordPolicyHint'
import { usePortalAuth } from '../../stores/auth'
import { toast } from '../../stores/toast'

/** label 在上的字段包装(纯受控输入,非 rhf);required 给红色星号(对齐 Register.tsx)。 */
function Field({
  label,
  required,
  children,
}: {
  label: string
  required?: boolean
  children: ReactNode
}) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ marginBottom: 4 }}>
        <Typography.Text>
          {label}
          {required && <span style={{ color: '#ff4d4f' }}> *</span>}
        </Typography.Text>
      </div>
      {children}
    </div>
  )
}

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
    if (messages.data) usePortalAuth.setState({ unreadMessages: 0 })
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

function MessageList({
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

/** 我的信息:只读档案 + 展示性字段编辑 + 修改密码。 */
export function ProfileView() {
  const profile = useQuery({
    queryKey: portalKeys.profile(),
    queryFn: ({ signal }) => portalApi.auth.profile(signal),
  })
  if (profile.isPending) return <Typography.Text type="secondary">加载中…</Typography.Text>
  if (profile.isError || !profile.data)
    return (
      <Alert
        type="error"
        title="档案加载失败,请稍后重试"
        action={
          <Button size="small" onClick={() => void profile.refetch()}>
            重试
          </Button>
        }
      />
    )
  return <ProfileForm key={profile.data.id} profile={profile.data} />
}

function ProfileForm({ profile: p }: { profile: PortalProfile }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState({
    customerName: p.customerName ?? '',
    email: p.email ?? '',
    companyName: p.companyName ?? '',
    companyTaxNo: p.companyTaxNo ?? '',
    bio: p.bio ?? '',
  })
  const [pwd, setPwd] = useState({ oldPassword: '', newPassword: '', confirmPassword: '' })
  const [pwdError, setPwdError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: () =>
      portalApi.auth.updateProfile({
        customerName: form.customerName || undefined,
        email: form.email || undefined,
        companyName: form.companyName || undefined,
        companyTaxNo: form.companyTaxNo || undefined,
        bio: form.bio || undefined,
      }),
    onSuccess: (latest) => {
      toast.success('已保存')
      if (latest)
        setForm({
          customerName: latest.customerName ?? '',
          email: latest.email ?? '',
          companyName: latest.companyName ?? '',
          companyTaxNo: latest.companyTaxNo ?? '',
          bio: latest.bio ?? '',
        })
      void queryClient.invalidateQueries({ queryKey: portalKeys.profile() })
    },
  })

  const changePwd = useMutation({
    mutationFn: () =>
      portalApi.auth.changePassword({
        oldPassword: pwd.oldPassword,
        newPassword: pwd.newPassword,
      }),
    onSuccess: () => {
      // 服务端改密轮换 SecurityStamp,其他设备会话随之失效(与管理端口径一致)
      toast.success('密码已修改,其他设备的登录已失效')
      setPwd({ oldPassword: '', newPassword: '', confirmPassword: '' })
      setPwdError(null)
    },
    onError: (e) => setPwdError(apiErrorMessage(e, '修改失败,请重试')),
  })

  // 密码提交统一入口:一致性校验前置(setPwdError 直出,不进 mutation 经 apiErrorMessage
  // 落兜底文案);busy 期吞 Enter 隐式提交与按钮连点(P8)
  const submitPwd = () => {
    if (changePwd.isPending) return
    if (pwd.newPassword !== pwd.confirmPassword) {
      setPwdError('两次输入的密码不一致')
      return
    }
    setPwdError(null)
    void changePwd.mutateAsync()
  }

  return (
    <Flex vertical gap={16} style={{ maxWidth: 720, margin: '0 auto' }}>
      <Card size="small" styles={{ body: { padding: 16 } }}>
        <Typography.Title level={4} style={{ marginTop: 0 }}>
          我的信息
        </Typography.Title>
        <Space size={[4, 4]} wrap style={{ marginBottom: 12 }}>
          <Tag>登录名:{p.loginName}</Tag>
          <Tag>
            类型:{p.level === 'Enterprise' ? '企业' : p.level === 'Expert' ? '专家' : '个人'}
          </Tag>
          <Tag
            color={
              p.status === 'Approved' ? 'success' : p.status === 'Pending' ? 'warning' : 'error'
            }
          >
            状态:{p.status === 'Approved' ? '已通过' : p.status === 'Pending' ? '待审核' : '未通过'}
          </Tag>
        </Space>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (save.isPending) return
            void save.mutateAsync()
          }}
        >
          <Flex vertical gap={16}>
            <Flex gap={16}>
              <Field label="姓名">
                <Input
                  value={form.customerName}
                  onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                />
              </Field>
              <Field label="手机号">
                <Input value={p.mobilePhone} disabled />
              </Field>
            </Flex>
            <Flex gap={16}>
              <Field label="证件号码">
                <Input value={p.idCardNo || '—'} disabled />
              </Field>
              <Field label="邮箱">
                <Input
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </Field>
            </Flex>
            {p.level === 'Enterprise' && (
              <Flex gap={16}>
                <Field label="公司名称">
                  <Input
                    value={form.companyName}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  />
                </Field>
                <Field label="公司税号">
                  <Input
                    value={form.companyTaxNo}
                    onChange={(e) => setForm({ ...form, companyTaxNo: e.target.value })}
                  />
                </Field>
              </Flex>
            )}
            <Field label="简介">
              <Input.TextArea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
              />
            </Field>
            <Button
              type="primary"
              style={{ alignSelf: 'flex-end' }}
              disabled={save.isPending}
              onClick={() => void save.mutateAsync()}
            >
              {save.isPending ? '保存中…' : '保存'}
            </Button>
          </Flex>
        </form>
      </Card>

      <Card size="small" styles={{ body: { padding: 16 } }}>
        <Typography.Title level={4} style={{ marginTop: 0 }}>
          修改密码
        </Typography.Title>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submitPwd()
          }}
        >
          <Flex vertical gap={16}>
            <Flex gap={16}>
              <Field label="原密码" required>
                <Input.Password
                  value={pwd.oldPassword}
                  onChange={(e) => setPwd({ ...pwd, oldPassword: e.target.value })}
                />
              </Field>
              <Field label="新密码" required>
                <Input.Password
                  value={pwd.newPassword}
                  onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })}
                />
                {/* 强度全交服务端权威校验(密码方案批次 5),硬编码「8 位」旧文案由策略提示替代 */}
                <div style={{ marginTop: 4 }}>
                  <PasswordPolicyHint />
                </div>
              </Field>
              <Field label="确认新密码" required>
                <Input.Password
                  value={pwd.confirmPassword}
                  onChange={(e) => setPwd({ ...pwd, confirmPassword: e.target.value })}
                />
              </Field>
            </Flex>
            {pwdError && <Alert type="error" title={pwdError} />}
            <Button
              style={{ alignSelf: 'flex-end' }}
              disabled={changePwd.isPending}
              onClick={submitPwd}
            >
              {changePwd.isPending ? '提交中…' : '修改密码'}
            </Button>
          </Flex>
        </form>
      </Card>

      <div style={{ textAlign: 'center' }}>
        <Typography.Text type="secondary">
          查看申报进度?<Link to="/my-projects">前往我的申报</Link>
        </Typography.Text>
      </div>
    </Flex>
  )
}

/** 404。 */
export function NotFound() {
  const navigate = useNavigate()
  return (
    <Card style={{ textAlign: 'center' }} styles={{ body: { padding: 48 } }}>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        页面不存在
      </Typography.Title>
      <Button onClick={() => void navigate({ to: '/' })}>返回首页</Button>
    </Card>
  )
}
