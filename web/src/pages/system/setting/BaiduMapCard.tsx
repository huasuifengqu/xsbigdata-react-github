import { adminApi } from '@/api/admin'
import { apiErrorMessage } from '@shared/api/http'
import { settingKeys } from '@shared/api/queries'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Flex, Input, Typography } from 'antd'
import { useState } from 'react'

export function BaiduMapCard() {
  const client = useQueryClient()
  const [draft, setDraft] = useState('')
  const config = useQuery({
    queryKey: settingKeys.map(),
    queryFn: ({ signal }) => adminApi.settings.map.get(signal),
  })
  const save = useMutation({
    scope: { id: 'map-settings' },
    mutationFn: async (enable: boolean) => {
      const current = await adminApi.settings.map.get()
      if (!current) throw new Error('地图配置读取失败')
      const keyBaidu = enable ? draft.trim() || current.keyBaidu : current.keyBaidu
      if (enable && !keyBaidu) throw new Error('请填写百度地图浏览器端 AK')
      const next = { ...current, keyBaidu, provider: enable ? 'baidu' : 'tencent' }
      await adminApi.settings.map.save(next)
      return next
    },
    onSuccess: (next) => {
      client.setQueryData(settingKeys.map(), next)
      setDraft('')
    },
  })
  const configured = Boolean(config.data?.keyBaidu)
  const active = configured && config.data?.provider === 'baidu'
  return (
    <Card
      size="small"
      title="百度地图 · 产业详情"
      loading={config.isPending}
      extra={config.data ? (active ? '已启用' : '使用内置地图') : null}
    >
      {!config.data ? (
        <Alert
          type="error"
          title="无法读取百度地图配置"
          action={<Button onClick={() => void config.refetch()}>重试</Button>}
        />
      ) : (
        <Flex vertical gap={12}>
          <Typography.Text type="secondary">
            内置地图使用自有园区图片和本地投影，无需密钥。启用百度地图后会显示百度标识和审图号，加载失败时自动切回内置地图。设备信息和综合用电仍用腾讯地图。
          </Typography.Text>
          <label htmlFor="baidu-map-key">百度地图浏览器端 AK</label>
          <Input.Password
            id="baidu-map-key"
            autoComplete="off"
            value={draft}
            placeholder={configured ? '已配置，留空保留原 AK' : '请输入 JavaScript API 浏览器端 AK'}
            disabled={save.isPending}
            onChange={(event) => {
              setDraft(event.target.value)
              save.reset()
            }}
          />
          <Typography.Text type="secondary">
            请在百度地图控制台允许当前站点的来源。仅填写浏览器端 AK，请勿填写 SK。
          </Typography.Text>
          <Flex wrap gap={8}>
            <Button
              type="primary"
              disabled={!draft.trim() && (active || !configured)}
              loading={save.isPending && save.variables}
              onClick={() => save.mutate(true)}
            >
              保存并启用百度地图
            </Button>
            <Button disabled={!active || save.isPending} onClick={() => save.mutate(false)}>
              切回内置地图
            </Button>
          </Flex>
          {save.isSuccess && <Alert type="success" title="产业地图配置已保存，请刷新大屏" />}
          {save.isError && <Alert type="error" title={apiErrorMessage(save.error)} />}
        </Flex>
      )}
    </Card>
  )
}
