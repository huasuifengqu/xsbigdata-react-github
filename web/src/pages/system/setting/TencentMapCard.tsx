import { adminApi } from '@/api/admin'
import { SaveOutlined } from '@ant-design/icons'
import { apiErrorMessage } from '@shared/api/http'
import { settingKeys } from '@shared/api/queries'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Flex, Input, Typography } from 'antd'
import { useState } from 'react'

export function TencentMapCard() {
  const client = useQueryClient()
  const [draft, setDraft] = useState('')
  const config = useQuery({
    queryKey: settingKeys.map(),
    queryFn: ({ signal }) => adminApi.settings.map.get(signal),
  })
  const save = useMutation({
    scope: { id: 'map-settings' },
    mutationFn: async (key: string) => {
      // PUT 一次更新所有地图配置，保留其他厂商已录入的 Key。
      const current = await adminApi.settings.map.get()
      if (!current) throw new Error('地图配置读取失败，请刷新重试')
      const next = {
        ...current,
        provider: current.provider === 'baidu' ? 'baidu' : 'tencent',
        keyTencent: key,
      }
      await adminApi.settings.map.save(next)
      return next
    },
    onSuccess: (next) => {
      client.setQueryData(settingKeys.map(), next)
      setDraft('')
    },
  })
  const configured = Boolean(config.data?.keyTencent)
  return (
    <Card
      size="small"
      title="腾讯地图"
      extra={configured ? '已配置' : config.isSuccess ? '未配置' : null}
      loading={config.isPending}
    >
      {config.isError || !config.data ? (
        <Alert
          type="error"
          title="无法读取地图配置"
          action={<Button onClick={() => void config.refetch()}>重试</Button>}
        />
      ) : (
        <Flex vertical gap={12}>
          <Typography.Text type="secondary">
            设备信息和综合用电大屏使用腾讯地图。产业首页的锡山地图由系统内置。
          </Typography.Text>
          <label htmlFor="tencent-map-key">JavaScript API GL Key</label>
          <Input.Password
            id="tencent-map-key"
            autoComplete="off"
            value={draft}
            disabled={save.isPending}
            placeholder={
              configured ? '输入新 Key 可替换现有配置' : '输入腾讯位置服务的浏览器端 Key'
            }
            onChange={(e) => {
              setDraft(e.target.value)
              save.reset()
            }}
          />
          <Typography.Text type="secondary">
            此 Key 会随地图请求发送到浏览器。请勿填写 SK 或其他服务端密钥。
          </Typography.Text>
          <div>
            <Button
              type="primary"
              icon={<SaveOutlined aria-hidden="true" />}
              aria-label="保存地图配置"
              loading={save.isPending}
              disabled={!draft.trim()}
              onClick={() => save.mutate(draft.trim())}
            >
              保存地图配置
            </Button>
          </div>
          {save.isSuccess && <Alert type="success" title="已保存，请刷新已打开的地图页面" />}
          {save.isError && <Alert type="error" title={apiErrorMessage(save.error)} />}
        </Flex>
      )}
    </Card>
  )
}
