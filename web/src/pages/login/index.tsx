import { valibotResolver } from '@hookform/resolvers/valibot'
import { apiErrorMessage } from '@shared/api/http'
import { authKeys } from '@shared/api/queries'
import { firstNavPath } from '@shared/api/types'
import { adminLoginSchema, type AdminLoginForm } from '@shared/schema/auth'
import { safeRedirect } from '@shared/effects/sessionRedirect'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Flex, Grid, Input, Space, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { authApi } from '../../api/auth'
import { useAuthActions } from '../../hooks/useAuthActions'
import { useAuthStore } from '../../stores/auth'

/** 管理端登录页:首次运行(required)自动转 /setup;成功后回跳 redirect 或首个可见菜单页。 */
export function LoginPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { login } = useAuthActions()
  const navItems = useAuthStore((s) => s.navItems)
  const [error, setError] = useState<string | null>(null)
  // 渐进验证码(2026-09-28 B5):首次登录失败后即展示,与后端"失败达阈值强制校验"配套——
  // 后端在失败次数 < 3 时不校验(带验证码提交亦会正常消费),达到阈值后缺失/错误即拒
  const [captcha, setCaptcha] = useState<{ captchaId: string; image: string } | null>(null)
  const [captchaCode, setCaptchaCode] = useState('')
  const screens = Grid.useBreakpoint()

  const refreshCaptcha = () => {
    setCaptchaCode('')
    authApi
      .captcha()
      .then(setCaptcha)
      .catch(() => setCaptcha(null))
  }
  useEffect(() => {
    // 验证码模块卸载时不再持有一次性题底引用
    return () => setCaptcha(null)
  }, [])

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
    if (setupRequired) void navigate('/setup', { replace: true })
  }, [setupRequired, navigate])

  // Controller 受控接线:register 直展在 antd 控件上不可用——antd Input 的 ref 是
  // 命令式句柄对象而非 DOM 元素,register 依赖 ref.value 读值会把键入值刷成 undefined
  const { control, handleSubmit, formState } = useForm<AdminLoginForm>({
    resolver: valibotResolver(adminLoginSchema),
    defaultValues: { username: '', password: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    try {
      await login(
        values.username,
        values.password,
        captcha && captchaCode.trim()
          ? { captchaId: captcha.captchaId, captchaCode: captchaCode.trim() }
          : undefined,
      )
      void navigate(safeRedirect(params.get('redirect')) ?? firstNavPath(navItems) ?? '/', {
        replace: true,
      })
    } catch (e) {
      setError(apiErrorMessage(e, '登录失败,请重试'))
      // 失败后展示验证码并换新题底(旧题底可能已被本次提交消费)
      refreshCaptcha()
    }
  })

  if (setupRequired) return <Navigate to="/setup" replace />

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
            {captcha && (
              <div>
                <div style={{ marginBottom: 4 }}>
                  <Typography.Text>验证码</Typography.Text>
                </div>
                <Space.Compact style={{ width: '100%' }}>
                  <Input
                    value={captchaCode}
                    onChange={(e) => setCaptchaCode(e.target.value)}
                    maxLength={8}
                    autoComplete="off"
                    placeholder="区分大小写不限,看不清点图刷新"
                    style={{ width: '100%' }}
                  />
                  {captcha.image && (
                    // 一次性题底的验证码图,点击即换新题(服务端一次性消费,失败自动刷新)
                    <Button
                      type="text"
                      aria-label="刷新验证码"
                      onClick={refreshCaptcha}
                      style={{ padding: 0, height: 32, lineHeight: 0 }}
                    >
                      <img
                        alt="验证码"
                        src={captcha.image}
                        style={{ height: 32, border: '1px solid #d9d9d9' }}
                      />
                    </Button>
                  )}
                </Space.Compact>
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
