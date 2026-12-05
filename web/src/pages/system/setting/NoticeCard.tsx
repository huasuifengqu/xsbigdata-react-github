import { adminApi, type NoticeItem } from '@/api/admin'
import { DeleteOutlined, PlusOutlined, SaveOutlined } from '@ant-design/icons'
import { apiErrorMessage } from '@shared/api/http'
import { settingKeys } from '@shared/api/queries'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Flex, Input, Typography, theme } from 'antd'
import { useState } from 'react'

/**
 * 园区公告维护卡(轻量版):若干条"标题/日期/正文"的整表覆盖保存,
 * 保存后工作台公告栏同键失效回刷。卡片在设置页由 Can 包裹(端点写位挂 systemSetting:manage)。
 */

const MAX_NOTICES = 20

/** 新增行的默认日期(本地当天,yyyy-MM-dd)。 */
function today(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** 卡片头:标题 + 副标题(与设置页既有卡片同款,antd Card 无 subheader)。 */
function CardTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <Flex vertical gap={2}>
      <span>{title}</span>
      <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
        {subtitle}
      </Typography.Text>
    </Flex>
  )
}

export function NoticeCard() {
  const notices = useQuery({
    queryKey: settingKeys.notices(),
    queryFn: ({ signal }) => adminApi.settings.notices.get(signal),
  })
  return (
    <Card
      size="small"
      title={
        <CardTitle
          title="园区公告"
          subtitle="工作台公告栏展示的条目;整表保存,清空全部即视为无公告"
        />
      }
    >
      {notices.isError ? (
        <Alert type="error" title="公告加载失败" />
      ) : notices.data ? (
        <NoticeForm items={notices.data} />
      ) : (
        <Typography.Text type="secondary">加载中…</Typography.Text>
      )}
    </Card>
  )
}

/** 表单内件:外件数据就绪才挂载,useState 初始值即回显,无 echo effect。 */
function NoticeForm({ items }: { items: NoticeItem[] }) {
  const { token } = theme.useToken()
  const queryClient = useQueryClient()
  const [rows, setRows] = useState<NoticeItem[]>(items)
  const [notice, setNotice] = useState<{ severity: 'success' | 'error'; text: string } | null>(null)

  const save = useMutation({
    mutationFn: () => adminApi.settings.notices.save(rows),
    onSuccess: () => {
      setNotice({ severity: 'success', text: '保存成功' })
      void queryClient.invalidateQueries({ queryKey: settingKeys.notices() })
    },
    onError: (e) => setNotice({ severity: 'error', text: apiErrorMessage(e) }),
  })

  const patch = (index: number, part: Partial<NoticeItem>) =>
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...part } : row)))

  return (
    <Flex vertical gap={16}>
      {rows.length === 0 && <Typography.Text type="secondary">暂无公告</Typography.Text>}
      {rows.map((row, index) => (
        <Flex
          key={index}
          vertical
          gap={8}
          style={{
            paddingBottom: 12,
            borderBottom: `1px solid ${token.colorBorderSecondary}`,
          }}
        >
          <Flex gap={8} align="center">
            <Input
              size="small"
              placeholder="公告标题"
              value={row.title}
              onChange={(e) => patch(index, { title: e.target.value })}
            />
            <Input
              size="small"
              style={{ width: 128, flexShrink: 0 }}
              placeholder="yyyy-MM-dd"
              value={row.date}
              onChange={(e) => patch(index, { date: e.target.value })}
            />
            <Button
              size="small"
              icon={<DeleteOutlined />}
              aria-label="删除该条公告"
              onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}
            />
          </Flex>
          <Input.TextArea
            rows={3}
            placeholder="公告正文"
            value={row.content}
            onChange={(e) => patch(index, { content: e.target.value })}
          />
        </Flex>
      ))}
      <Flex gap={8}>
        <Button
          icon={<PlusOutlined />}
          disabled={rows.length >= MAX_NOTICES}
          onClick={() => setRows((prev) => [...prev, { title: '', content: '', date: today() }])}
        >
          新增公告
        </Button>
        <Button
          type="primary"
          icon={<SaveOutlined />}
          loading={save.isPending}
          onClick={() => void save.mutateAsync()}
        >
          保存
        </Button>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        至多 {MAX_NOTICES} 条;标题不超过 100 字、正文不超过 2000 字,日期格式 yyyy-MM-dd。
      </Typography.Text>
      {notice && <Alert type={notice.severity} title={notice.text} />}
    </Flex>
  )
}
