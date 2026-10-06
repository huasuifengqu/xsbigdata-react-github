import { adminApi } from '@/api/admin'
import { SaveOutlined } from '@ant-design/icons'
import { apiErrorMessage } from '@shared/api/http'
import { settingKeys } from '@shared/api/queries'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Flex, Input, Typography } from 'antd'
import { useState } from 'react'

/**
 * 口令策略配置卡(密码方案批次 4):管理员自定义违禁词的回显与全量保存。
 * 词表是安全边界的一部分(弱口令判据),与外部地址同档仅 systemSetting:manage
 * 可见可维护——卡片在设置页由 Can 包裹,无权限不渲染(端点本身也挂权限码)。
 */

/** 违禁词录入规则(与服务端 PasswordDenyList.ParseCustomTokens 同口径的提示文案)。 */
const DENY_TOKENS_HELPER =
  '每行一个词,3-32 位可见字符;保存后小写归一去重,至多 200 词,立即对所有设密入口生效。'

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

export function PasswordPolicyCard() {
  const config = useQuery({
    queryKey: settingKeys.passwordPolicy(),
    queryFn: ({ signal }) => adminApi.settings.passwordPolicy.get(signal),
  })
  return (
    <Card
      size="small"
      title={
        <CardTitle
          title="口令策略"
          subtitle="自定义违禁词作为内置词表/键盘图案判据的补充,命中即拒绝该口令"
        />
      }
    >
      {config.isError ? (
        <Alert type="error" title="配置加载失败" />
      ) : config.data ? (
        <DenyTokensForm customDenyTokens={config.data.customDenyTokens} />
      ) : (
        <Typography.Text type="secondary">加载中…</Typography.Text>
      )}
    </Card>
  )
}

/** 表单内件:外件数据就绪才挂载,useState 初始值即回显,无 echo effect。 */
function DenyTokensForm({ customDenyTokens }: { customDenyTokens: string | null }) {
  const queryClient = useQueryClient()
  const [text, setText] = useState(customDenyTokens ?? '')
  const [notice, setNotice] = useState<{ severity: 'success' | 'error'; text: string } | null>(null)

  const save = useMutation({
    mutationFn: () =>
      // 空白内容归一 null:服务端空值删行 = 清空恢复默认词表
      adminApi.settings.passwordPolicy.save({ customDenyTokens: text.trim() ? text : null }),
    onSuccess: () => {
      setNotice({ severity: 'success', text: '保存成功' })
      void queryClient.invalidateQueries({ queryKey: settingKeys.passwordPolicy() })
    },
    onError: (e) => setNotice({ severity: 'error', text: apiErrorMessage(e) }),
  })

  return (
    <Flex vertical gap={16}>
      <div>
        <div style={{ marginBottom: 4 }}>
          <Typography.Text>自定义违禁词</Typography.Text>
        </div>
        <Input.TextArea
          rows={4}
          placeholder={'每行一个违禁词,如:\n项目部\n办公室'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div style={{ marginTop: 2 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {DENY_TOKENS_HELPER}
          </Typography.Text>
        </div>
      </div>
      <div>
        <Button
          type="primary"
          icon={<SaveOutlined />}
          loading={save.isPending}
          onClick={() => void save.mutateAsync()}
        >
          保存
        </Button>
      </div>
      {notice && <Alert type={notice.severity} title={notice.text} />}
    </Flex>
  )
}
