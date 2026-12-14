import { adminApi, type ExternalSettings, type PlatformConfig } from '@/api/admin'

import { PERMS } from '@/api/perms'

import { Can } from '@/components/Can'

import { SaveOutlined } from '@ant-design/icons'

import { apiErrorMessage } from '@shared/api/http'

import { settingKeys } from '@shared/api/queries'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Alert, Button, Card, Flex, Input, Typography } from 'antd'

import type { ReactNode } from 'react'

import { useState } from 'react'

import { NoticeCard } from './NoticeCard'
import { TencentMapCard } from './TencentMapCard'
import { BaiduMapCard } from './BaiduMapCard'
import { PasswordPolicyCard } from './PasswordPolicyCard'

/** 外部服务地址四配置项的展示元数据。 */
const EXTERNAL_ITEMS: {
  key: keyof ExternalSettings
  label: string
  placeholder: string
  tip: string
}[] = [
  {
    key: 'bi9930',
    label: '9930 BI 服务',
    placeholder: '如 http://x.x.x.x:9930',
    tip: '设备大屏/传感器实时与历史数据出口(沿用的原独立服务)',
  },
  {
    key: 'insect',
    label: '虫情监测平台',
    placeholder: '如 http://www.sennor.net',
    tip: '虫情数据第三方平台(老系统经 9930 代理,新系统直连其接口)',
  },
  {
    key: 'huace',
    label: '华测无人农场',
    placeholder: '如 https://xxx.huace.cn',
    tip: '无人农机监控平台(嵌入或数据对接)',
  },
  {
    key: 'power',
    label: '紫泉电力 SaaS',
    placeholder: '如 http://x.x.x.x:9876',
    tip: '综合能源平台(电力大屏数据主人,新系统仅代理转发)',
  },
]

/** 卡片头:标题 + 副标题(antd Card 无 subheader,并入 title 节点)。 */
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

/** 字段外壳:label 在上 + 控件 + helper 文案。 */
function FieldShell({
  label,
  helper,
  children,
}: {
  label: string
  helper: string
  children: ReactNode
}) {
  return (
    <div>
      <div style={{ marginBottom: 4 }}>
        <Typography.Text>{label}</Typography.Text>
      </div>
      {children}
      <div style={{ marginTop: 2 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {helper}
        </Typography.Text>
      </div>
    </div>
  )
}

/** 系统设置，写操作走 systemSetting:manage。 */
export function SettingPage() {
  return (
    <Flex vertical gap={24} style={{ maxWidth: 768 }}>
      <ExternalServiceCard />
      <PlatformCard
        title="无人农机平台"
        subtitle="联适 UM 平台;登录经本系统后端代理,凭据不进前端"
        baseUrlPlaceholder="如 https://um.allynav.cn"
        baseUrlTip="监控页嵌入与代登共用该地址;改动后需同步后端 CSP frame-src 白名单"
        queryKey={settingKeys.machinery()}
        load={adminApi.machinery.config.get}
        save={adminApi.machinery.config.save}
        testFn={async () => {
          await adminApi.machinery.config.viewUrl()
          return '连接正常,已成功获取无人农机平台会话'
        }}
      />
      <PlatformCard
        title="农联网平台"
        subtitle="设备信息大屏第三方采集点数据源"
        baseUrlPlaceholder="如 https://ai.junnongwulian.com:8075"
        baseUrlTip="老版域名已失效;平台更换地址后在此更新并保存即可,无需改代码"
        queryKey={settingKeys.deviceInfo()}
        load={adminApi.deviceInfo.config.get}
        save={adminApi.deviceInfo.config.save}
        testFn={async () => {
          await adminApi.deviceInfo.config.collectPoints()
          return '连接正常,采集点清单获取成功'
        }}
      />
      {/* 口令策略卡:端点与写位都挂 systemSetting:manage,无权限整卡不渲染(不露加载失败) */}
      <Can permission={PERMS.systemSetting.manage}>
        <PasswordPolicyCard />
        <BaiduMapCard />
        <TencentMapCard />
      </Can>
      {/* 园区公告维护(轻量版):读对登录用户开放、写挂 systemSetting:manage,故整卡按写权限渲染 */}
      <Can permission={PERMS.systemSetting.manage}>
        <NoticeCard />
      </Can>
    </Flex>
  )
}

/**
 * 卡片 1:外部服务地址(空值 = 删除配置;测试连接 = 先保存再探测)。
 * 外件拉配置,数据就绪挂表单内件——内件 useState 初始值即回显,无 echo effect。
 */
function ExternalServiceCard() {
  const config = useQuery({
    queryKey: settingKeys.external(),
    queryFn: ({ signal }) => adminApi.settings.external.get(signal),
  })
  return (
    <Card
      size="small"
      title={
        <CardTitle
          title="外部服务地址"
          subtitle="沿用的第三方服务出口;大屏/曲线/虫情页面经本系统代理访问,内网地址不对外暴露"
        />
      }
    >
      {config.isError ? (
        <Alert type="error" title="配置加载失败" />
      ) : config.data ? (
        <ExternalForm config={config.data} />
      ) : (
        <Typography.Text type="secondary">加载中…</Typography.Text>
      )}
    </Card>
  )
}

function ExternalForm({ config }: { config: Partial<ExternalSettings> }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<ExternalSettings>({
    bi9930: config.bi9930 ?? '',
    insect: config.insect ?? '',
    huace: config.huace ?? '',
    power: config.power ?? '',
  })
  const [notice, setNotice] = useState<{
    severity: 'success' | 'error' | 'warning'
    text: string
  } | null>(null)

  const save = useMutation({
    mutationFn: () => adminApi.settings.external.save(form),
    onSuccess: () => {
      setNotice({ severity: 'success', text: '保存成功' })
      void queryClient.invalidateQueries({ queryKey: settingKeys.external() })
    },
    onError: (e) => setNotice({ severity: 'error', text: apiErrorMessage(e) }),
  })

  const probe = useMutation({
    // 可达性结论直接落 notice:throw 会被 apiErrorMessage 折算成兜底文案,"目标服务不可达"永远不显示
    mutationFn: (service: string) => adminApi.settings.external.probe(service),
    onSuccess: (result) => {
      if (!result?.reachable) {
        setNotice({ severity: 'error', text: '目标服务不可达' })
        return
      }
      setNotice({ severity: 'success', text: '连接正常' })
    },
    onError: (e) => setNotice({ severity: 'error', text: apiErrorMessage(e, '连接失败') }),
  })

  const testConnect = async (key: keyof ExternalSettings) => {
    if (!form[key]) {
      setNotice({ severity: 'warning', text: '请先填写地址并保存' })
      return
    }
    const saved = await save
      .mutateAsync()
      .then(() => true)
      .catch(() => false)
    if (saved) void probe.mutateAsync(key)
  }

  return (
    <Flex vertical gap={16}>
      {EXTERNAL_ITEMS.map((item) => (
        <Flex key={item.key} gap={8} align="flex-start" wrap="wrap">
          <div style={{ width: 384 }}>
            <FieldShell label={item.label} helper={item.tip}>
              <Input
                size="small"
                placeholder={item.placeholder}
                value={form[item.key] ?? ''}
                onChange={(e) => setForm({ ...form, [item.key]: e.target.value })}
              />
            </FieldShell>
          </div>
          <Can permission={PERMS.systemSetting.manage}>
            <Button
              style={{ marginTop: 26 }}
              disabled={save.isPending || probe.isPending}
              onClick={() => void testConnect(item.key)}
            >
              测试连接
            </Button>
          </Can>
        </Flex>
      ))}
      <Can permission={PERMS.systemSetting.manage}>
        <Button
          type="primary"
          icon={<SaveOutlined />}
          loading={save.isPending}
          onClick={() => void save.mutateAsync()}
        >
          保存
        </Button>
      </Can>
      {notice && <Alert type={notice.severity} title={notice.text} />}
    </Flex>
  )
}

/**
 * 卡片 2/3 共形:第三方平台凭据(密码不回显、留空 = 不修改;测试连接走真实代理)。
 * 外件拉配置,数据就绪挂表单内件——内件 useState 初始值即回显,无 echo effect。
 */
function PlatformCard({
  title,
  subtitle,
  baseUrlPlaceholder,
  baseUrlTip,
  queryKey,
  load,
  save,
  testFn,
}: {
  title: string
  subtitle: string
  baseUrlPlaceholder: string
  baseUrlTip: string
  queryKey: readonly string[]
  load: (signal: AbortSignal) => Promise<PlatformConfig | null>
  save: (body: {
    baseUrl: string | null
    username: string | null
    password?: string
  }) => Promise<unknown>
  testFn: () => Promise<string>
}) {
  const config = useQuery({ queryKey, queryFn: ({ signal }) => load(signal) })
  return (
    <Card size="small" title={<CardTitle title={title} subtitle={subtitle} />}>
      {config.isError ? (
        <Alert type="error" title="配置加载失败" />
      ) : config.data ? (
        <PlatformForm
          config={config.data}
          baseUrlPlaceholder={baseUrlPlaceholder}
          baseUrlTip={baseUrlTip}
          save={save}
          testFn={testFn}
        />
      ) : (
        <Typography.Text type="secondary">加载中…</Typography.Text>
      )}
    </Card>
  )
}

function PlatformForm({
  config,
  baseUrlPlaceholder,
  baseUrlTip,
  save,
  testFn,
}: {
  config: PlatformConfig
  baseUrlPlaceholder: string
  baseUrlTip: string
  save: (body: {
    baseUrl: string | null
    username: string | null
    password?: string
  }) => Promise<unknown>
  testFn: () => Promise<string>
}) {
  const [form, setForm] = useState({
    baseUrl: config.baseUrl ?? '',
    username: config.username ?? '',
    password: '',
  })
  const [notice, setNotice] = useState<{ severity: 'success' | 'error'; text: string } | null>(null)
  const [testing, setTesting] = useState(false)

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        baseUrl: form.baseUrl || null,
        username: form.username || null,
        // 密码留空 = 不修改(exactOptionalPropertyTypes 下以条件展开表达"不传")
        ...(form.password ? { password: form.password } : {}),
      }),
    onSuccess: () => {
      setNotice({ severity: 'success', text: '保存成功' })
      setForm((f) => ({ ...f, password: '' }))
    },
    onError: (e) => setNotice({ severity: 'error', text: apiErrorMessage(e) }),
  })

  const test = async () => {
    setTesting(true)
    setNotice(null)
    try {
      const message = await testFn()
      setNotice({ severity: 'success', text: message })
    } catch (e) {
      setNotice({ severity: 'error', text: apiErrorMessage(e, '连接失败') })
    } finally {
      setTesting(false)
    }
  }

  return (
    <Flex vertical gap={16}>
      <div style={{ width: 384 }}>
        <FieldShell label="平台地址" helper={baseUrlTip}>
          <Input
            size="small"
            placeholder={baseUrlPlaceholder}
            value={form.baseUrl}
            onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
          />
        </FieldShell>
      </div>
      <div style={{ width: 384 }}>
        <div style={{ marginBottom: 4 }}>
          <Typography.Text>账号</Typography.Text>
        </div>
        <Input
          size="small"
          autoComplete="off"
          value={form.username}
          onChange={(e) => setForm({ ...form, username: e.target.value })}
        />
      </div>
      <Flex gap={8} align="flex-start" wrap="wrap">
        <div style={{ width: 384 }}>
          <FieldShell label="密码" helper="密码加密存储、接口不回显">
            <Input.Password
              size="small"
              autoComplete="new-password"
              placeholder={config.hasPassword ? '已配置(留空 = 不修改)' : '平台登录密码'}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </FieldShell>
        </div>
        <Can permission={PERMS.systemSetting.manage}>
          <Button style={{ marginTop: 26 }} disabled={testing} onClick={() => void test()}>
            测试连接
          </Button>
        </Can>
      </Flex>
      <Can permission={PERMS.systemSetting.manage}>
        <Button
          type="primary"
          icon={<SaveOutlined />}
          loading={saveMutation.isPending}
          onClick={() => void saveMutation.mutateAsync()}
        >
          保存
        </Button>
      </Can>
      {notice && <Alert type={notice.severity} title={notice.text} />}
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        加载失败时保持当前表单;代理地址改动保存后即时生效、无需发版。
      </Typography.Text>
    </Flex>
  )
}
