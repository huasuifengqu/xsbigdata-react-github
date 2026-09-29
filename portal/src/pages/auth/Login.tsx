import { valibotResolver } from '@hookform/resolvers/valibot'

import { apiErrorMessage } from '@shared/api/http'

import { portalKeys } from '@shared/api/queries'

import { portalLoginSchema, type PortalLoginForm } from '@shared/schema/portal'

import { safeRedirect } from '@shared/effects/sessionRedirect'

import { keyActivator } from '@shared/utils/a11y'

import { useQuery, useQueryClient } from '@tanstack/react-query'

import { Alert, Button, Card, Flex, Input, Typography } from 'antd'

import { useState } from 'react'

import { Controller, useForm } from 'react-hook-form'

import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'

import { portalApi, type CaptchaChallenge } from '../../api/portal'

import { usePortalAuthActions } from '../../hooks/usePortalAuthActions'

/** 门户登录:图形验证码(点击刷新);成功整页跳 redirect(重签防伪令牌)。 */
export function LoginPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  // 注册页跳转携带的 state(P9):注册已提交的回执提示;读后不清,登录成功 replace 跳走后自然不残留
  const location = useLocation()
  const registered = (location.state as { registered?: boolean } | null)?.registered === true
  const { login } = usePortalAuthActions()
  const [error, setError] = useState<string | null>(null)
  // 验证码经 react-query 加载(点击刷新 = invalidate)
  const queryClient = useQueryClient()
  const captchaQuery = useQuery({
    queryKey: portalKeys.captcha(),
    queryFn: ({ signal }) => portalApi.auth.captcha(signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
  const captcha: CaptchaChallenge | null = captchaQuery.data ?? null
  const refreshCaptcha = () =>
    void queryClient.invalidateQueries({ queryKey: portalKeys.captcha() })

  // Controller 受控接线:register 直展依赖 ref.value 读值,antd Input 的 ref 是命令式
  // 句柄而非 DOM 元素,会把键入值刷成 undefined
  const { control, handleSubmit, formState } = useForm<PortalLoginForm>({
    resolver: valibotResolver(portalLoginSchema),
    defaultValues: { loginName: '', password: '', captchaCode: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    if (!captcha) {
      void refreshCaptcha()
      setError('验证码未加载,请点击验证码区域重试')
      return
    }
    try {
      await login(values.loginName, values.password, captcha.captchaId, values.captchaCode)
      void navigate(safeRedirect(params.get('redirect')) ?? '/', { replace: true })
    } catch (e) {
      setError(apiErrorMessage(e, '登录失败,请重试'))
      void refreshCaptcha()
    }
  })

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 48,
        flexWrap: 'wrap',
        padding: 16,
        background: 'url(/img/login/BG.avif) center / cover no-repeat #0b2530',
      }}
    >
      {/* 左侧宣传区 900px 以下隐藏、以上显示 */}
      <style>{`.login-hero { display: none; } @media (min-width: 900px) { .login-hero { display: block; } }`}</style>
      <div className="login-hero" style={{ textAlign: 'center' }}>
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
          level={3}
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
          level={4}
          style={{
            color: '#00fcff',
            textShadow: '0 2px 12px rgba(0,0,0,0.6)',
            letterSpacing: 2,
            marginTop: 0,
          }}
        >
          综合运营服务平台
        </Typography.Title>
      </div>
      <Card
        style={{ width: 380, background: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(6px)' }}
        styles={{ body: { padding: 32 } }}
      >
        <Typography.Title level={4} style={{ textAlign: 'center', marginTop: 0 }}>
          锡山区综合运营服务平台
        </Typography.Title>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            登录后可使用供需对接、项目申报等服务
          </Typography.Text>
        </div>
        <form noValidate onSubmit={onSubmit}>
          <Flex vertical gap={16}>
            {registered && (
              <Alert type="success" title="注册已提交,等待管理员审核通过后即可登录" />
            )}
            <div>
              <div style={{ marginBottom: 4 }}>
                <Typography.Text>登录名</Typography.Text>
              </div>
              <Controller
                name="loginName"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    maxLength={64}
                    status={formState.errors.loginName ? 'error' : ''}
                  />
                )}
              />
              {formState.errors.loginName && (
                <div role="alert" style={{ marginTop: 2 }}>
                  <Typography.Text type="danger">
                    {formState.errors.loginName.message}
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
                  <Input.Password {...field} status={formState.errors.password ? 'error' : ''} />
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
            <Flex align="center" gap={8}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ marginBottom: 4 }}>
                  <Typography.Text>验证码</Typography.Text>
                </div>
                <Controller
                  name="captchaCode"
                  control={control}
                  render={({ field }) => (
                    <Input
                      {...field}
                      maxLength={8}
                      status={formState.errors.captchaCode ? 'error' : ''}
                    />
                  )}
                />
                {formState.errors.captchaCode && (
                  <div role="alert" style={{ marginTop: 2 }}>
                    <Typography.Text type="danger">
                      {formState.errors.captchaCode.message}
                    </Typography.Text>
                  </div>
                )}
              </div>
              <div
                role="button"
                tabIndex={0}
                onClick={refreshCaptcha}
                onKeyDown={keyActivator(refreshCaptcha)}
                title="点击刷新"
                style={{
                  width: 120,
                  height: 40,
                  cursor: 'pointer',
                  flexShrink: 0,
                  border: '1px solid #f0f0f0',
                  borderRadius: 8,
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {captchaQuery.isError ? (
                  <Typography.Text type="danger" style={{ fontSize: 12 }}>
                    加载失败,点击重试
                  </Typography.Text>
                ) : captcha ? (
                  // 服务端栅格化的 PNG data URL(非用户内容),img 直出——
                  // R6 复审后不再有 dangerouslySetInnerHTML(SVG 明文含答案且走内联 HTML)
                  <img
                    className="captcha-box"
                    src={captcha.image}
                    alt="图形验证码"
                    style={{ width: 120, height: 40, display: 'block', borderRadius: 4 }}
                  />
                ) : (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    加载中
                  </Typography.Text>
                )}
              </div>
            </Flex>
            {error && <Alert type="error" title={error} />}
            <Button type="primary" htmlType="submit" block disabled={formState.isSubmitting}>
              {formState.isSubmitting ? '登录中…' : '登 录'}
            </Button>
            <div style={{ textAlign: 'center' }}>
              <Typography.Text>
                还没有账号?<Link to="/register">立即注册</Link>
              </Typography.Text>
            </div>
          </Flex>
        </form>
      </Card>
    </div>
  )
}
