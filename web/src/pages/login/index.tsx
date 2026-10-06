import { valibotResolver } from '@hookform/resolvers/valibot'
import { apiErrorMessage } from '@shared/api/http'
import { authKeys } from '@shared/api/queries'
import { firstNavPath } from '@shared/api/types'
import { adminLoginSchema, type AdminLoginForm } from '@shared/schema/auth'
import { AltchaField } from '@shared/components/AltchaField'
import { safeRedirect } from '@shared/effects/sessionRedirect'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { Alert, Button, Card, Flex, Grid, Input, Typography } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { authApi } from '../../api/auth'
import { useAuthActions } from '../../hooks/useAuthActions'
import { useAuthStore } from '../../stores/auth'

/** 管理端登录页:首次运行(required)自动转 /setup;成功后回跳 redirect 或首个可见菜单页。 */
export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  // search 临时内核:读原始查询串 searchStr(TanStack 的 location.search 是解析后
  // 的对象,不能直接进 URLSearchParams),手工解析原样保留;schema 化另批处理
  const params = useMemo(() => new URLSearchParams(location.searchStr), [location.searchStr])
  const { login } = useAuthActions()
  const navItems = useAuthStore((s) => s.navItems)
  const [error, setError] = useState<string | null>(null)
  // 渐进人机验证(ALTCHA PoW,2026-10-04 替代图形验证码;B5 语义保留):首次登录失败后
  // 即展示控件,与后端"失败达阈值强制校验"配套——后端在失败次数 < 3 时不校验(带 payload
  // 提交亦会正常消费),达到阈值后缺失/无效即拒
  const [altchaRequired, setAltchaRequired] = useState(false)
  const [altchaPayload, setAltchaPayload] = useState<string | null>(null)
  // 失败后换新挑战的重挂键:旧 payload 已被服务端 nonce 一次性消费,重挂拉新题最确定
  const [altchaEpoch, setAltchaEpoch] = useState(0)
  const screens = Grid.useBreakpoint()

  // 首次运行探测:bootstrap admin 未设密码时任何登录尝试都无从谈起,转设置页。
  // 探测失败(后端不可达)按无需设置处理,不把后端故障伪装成"需要初始化"
  const { data: setupRequired } = useQuery({
    queryKey: authKeys.setupState(),
    queryFn: async ({ signal }) => {
      const state = await authApi.setupState(signal)
      return state?.required ?? false
    },
    retry: false,
  })
  useEffect(() => {
    if (setupRequired) void navigate({ to: '/setup', replace: true })
  }, [setupRequired, navigate])

  // Controller 受控接线:register 直展在 antd 控件上不可用——antd Input 的 ref 是
  // 命令式句柄对象而非 DOM 元素,register 依赖 ref.value 读值会把键入值刷成 undefined
  const { control, handleSubmit, formState } = useForm<AdminLoginForm>({
    resolver: valibotResolver(adminLoginSchema),
    defaultValues: { username: '', password: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    // 渐进要求的验证未完成时前端先拦(免一次必败请求);真达阈值时后端同文案兜底
    if (altchaRequired && !altchaPayload) {
      setError('请完成人机验证后再登录')
      return
    }
    try {
      await login(values.username, values.password, altchaPayload ?? undefined)
      void navigate({
        to: safeRedirect(params.get('redirect')) ?? firstNavPath(navItems) ?? '/',
        replace: true,
      })
    } catch (e) {
      setError(apiErrorMessage(e, '登录失败,请重试'))
      // 失败后展示人机验证并换新挑战(payload 已被消费则必失效,未消费也一并作废取新)
      setAltchaRequired(true)
      setAltchaPayload(null)
      setAltchaEpoch((n) => n + 1)
    }
  })

  // 首次运行转设置页:导航由上方 effect 落位,此处保证转场窗口不闪登录表单
  // (旧 <Navigate> 的渲染形态同为 null;TanStack 的组件式 Navigate 以 props 对象
  // 身份去重,转场异步窗口内会被每帧重渲染无限重启,弃用)
  if (setupRequired) return null

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        gap: 48,
        flexWrap: 'wrap',
        // 登录页背景(锡山田园实景)
        background: 'url(/img/login/BG.avif) center / cover no-repeat',
      }}
    >
      {/* md 以下隐藏左侧品牌区(原 display 断点等价改写) */}
      <div style={{ textAlign: 'center', display: screens.md ? 'block' : 'none' }}>
        <img
          src="/img/login/map.avif"
          alt="锡山区地图"
          style={{
            maxWidth: 420,
            width: '38vw',
            filter: 'drop-shadow(0 8px 24px rgba(0,0,0,0.45))',
          }}
        />
        <Typography.Title
          level={2}
          style={{
            color: '#00fcff',
            textShadow: '0 2px 12px rgba(0,0,0,0.6)',
            letterSpacing: 4,
            marginTop: 8,
          }}
        >
          锡山区
        </Typography.Title>
        <Typography.Title
          level={3}
          style={{ color: '#00fcff', textShadow: '0 2px 12px rgba(0,0,0,0.6)', letterSpacing: 2 }}
        >
          综合运营服务平台
        </Typography.Title>
      </div>
      <Card
        style={{
          width: 380,
          maxWidth: '100%',
          background: 'rgba(255,255,255,0.9)',
          backdropFilter: 'blur(6px)',
        }}
        styles={{ body: { padding: 32 } }}
      >
        <Typography.Title level={3} style={{ textAlign: 'center', marginBottom: 8 }}>
          锡山区农业数字化平台
        </Typography.Title>
        <Typography.Paragraph type="secondary" style={{ textAlign: 'center', marginBottom: 24 }}>
          综合运营服务管理平台 · 管理端
        </Typography.Paragraph>
        <form onSubmit={onSubmit} noValidate>
          <Flex vertical gap={16}>
            <div>
              <div style={{ marginBottom: 4 }}>
                <Typography.Text>用户名</Typography.Text>
              </div>
              <Controller
                name="username"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    autoComplete="username"
                    status={formState.errors.username ? 'error' : ''}
                    style={{ width: '100%' }}
                  />
                )}
              />
              {formState.errors.username && (
                <div role="alert" style={{ marginTop: 2 }}>
                  <Typography.Text type="danger">
                    {formState.errors.username.message}
                  </Typography.Text>
                </div>
              )}
            </div>
            <div>
              <div style={{ marginBottom: 4 }}>
                <Typography.Text>密码</Typography.Text>
              </div>
              <Controller
                name="password"
                control={control}
                render={({ field }) => (
                  <Input.Password
                    {...field}
                    autoComplete="current-password"
                    status={formState.errors.password ? 'error' : ''}
                    style={{ width: '100%' }}
                  />
                )}
              />
              {formState.errors.password && (
                <div role="alert" style={{ marginTop: 2 }}>
                  <Typography.Text type="danger">
                    {formState.errors.password.message}
                  </Typography.Text>
                </div>
              )}
            </div>
            {altchaRequired && (
              <div>
                <div style={{ marginBottom: 4 }}>
                  <Typography.Text>人机验证</Typography.Text>
                </div>
                {/* 失败后展示;key 重挂即拉新挑战(PoW 后台自动求解,用户无感) */}
                <AltchaField
                  key={altchaEpoch}
                  challengeUrl="/api/auth/captcha"
                  onPayload={setAltchaPayload}
                />
              </div>
            )}
            {error && <Alert type="error" title={error} />}
            <Button type="primary" htmlType="submit" block disabled={formState.isSubmitting}>
              {formState.isSubmitting ? '登录中…' : '登 录'}
            </Button>
          </Flex>
        </form>
      </Card>
    </div>
  )
}
