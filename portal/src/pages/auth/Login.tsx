import { valibotResolver } from '@hookform/resolvers/valibot'

import { apiErrorMessage } from '@shared/api/http'

import { portalKeys } from '@shared/api/queries'

import { AltchaField } from '@shared/components/AltchaField'
import { SiteFooter } from '@shared/components/SiteFooter'

import { safeRedirect } from '@shared/effects/sessionRedirect'

import { portalLoginSchema, type PortalLoginForm } from '@shared/schema/portal'

import { useQuery } from '@tanstack/react-query'

import { Link, useLocation, useNavigate, useSearch } from '@tanstack/react-router'

import { Alert, Button, Card, Flex, Input, Typography } from 'antd'

import { useState } from 'react'

import { Controller, useForm } from 'react-hook-form'

import { portalApi } from '../../api/portal'

import { usePortalAuthActions } from '../../hooks/usePortalAuthActions'

/** 门户登录:ALTCHA 人机验证(强制);成功整页跳 redirect(重签防伪令牌)。 */
export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  // redirect/reason 经 /login 路由的 validateSearch(loginSearchSchema)类型化解析:
  // redirect 缺失为 undefined(地址栏裸路径),脏值回落 ''由 safeRedirect 白名单拒绝;
  // reason 仅认 sessionRedirect 401 跳转附带的 'expired',脏值已剥成 undefined
  const { redirect, reason } = useSearch({ from: '/login' })
  // 会话失效回跳横幅(#5):顶部警示,登录成功/路由变化自然消失,无需清理逻辑
  const expired = reason === 'expired'
  // 注册页跳转携带的 state(P9):注册已提交的回执提示;读后不清,登录成功 replace 跳走后自然不残留
  const registered = (location.state as { registered?: boolean } | null)?.registered === true
  const { login } = usePortalAuthActions()
  const [error, setError] = useState<string | null>(null)
  // 合规页脚(ICP/公安备案号):登录页是门户唯一的匿名落点,备案声明必须在此可见
  const siteInfo = useQuery({
    queryKey: portalKeys.siteInfo(),
    queryFn: ({ signal }) => portalApi.content.siteInfo(signal),
    staleTime: 30 * 60 * 1000,
    retry: false,
  })
  // ALTCHA 人机验证(2026-10-04 替代图形验证码,强制):常驻控件自动求解,失败后重挂换新挑战
  const [altchaPayload, setAltchaPayload] = useState<string | null>(null)
  const [altchaEpoch, setAltchaEpoch] = useState(0)

  // Controller 受控接线:register 直展依赖 ref.value 读值,antd Input 的 ref 是命令式
  // 句柄而非 DOM 元素,会把键入值刷成 undefined
  const { control, handleSubmit, formState } = useForm<PortalLoginForm>({
    resolver: valibotResolver(portalLoginSchema),
    defaultValues: { loginName: '', password: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    // 强制人机验证:payload 未就绪前端先拦(后端必拒,文案一致兜底)
    if (!altchaPayload) {
      setError('请完成人机验证')
      return
    }
    try {
      await login(values.loginName, values.password, altchaPayload)
      void navigate({ to: safeRedirect(redirect) ?? '/', replace: true })
    } catch (e) {
      setError(apiErrorMessage(e, '登录失败,请重试'))
      // 失败换新挑战:旧 payload 已被服务端 nonce 一次性消费,重挂拉新题
      setAltchaPayload(null)
      setAltchaEpoch((n) => n + 1)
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
        position: 'relative',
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
          农业数字化综合运营服务平台
        </Typography.Title>
      </div>
      <Card
        style={{ width: 380, background: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(6px)' }}
        styles={{ body: { padding: 32 } }}
      >
        <Typography.Title level={4} style={{ textAlign: 'center', marginTop: 0 }}>
          锡山区农业数字化综合运营服务平台
        </Typography.Title>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            登录后可使用供需对接、项目申报等服务
          </Typography.Text>
        </div>
        <form noValidate onSubmit={onSubmit}>
          <Flex vertical gap={16}>
            {expired && <Alert type="warning" title="登录已过期,请重新登录" />}
            {registered && <Alert type="success" title="注册已提交,等待管理员审核通过后即可登录" />}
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
                    autoComplete="username"
                    // 移动端键盘回车键提示:登录名是首字段,回车即进下一步(提交表单)
                    enterKeyHint="go"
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
                  <Input.Password
                    {...field}
                    autoComplete="current-password"
                    // 密码是末字段,回车即提交:键盘给出「完成」提示引导直接收束登录
                    enterKeyHint="done"
                    status={formState.errors.password ? 'error' : ''}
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
            <div>
              <div style={{ marginBottom: 4 }}>
                <Typography.Text>人机验证</Typography.Text>
              </div>
              {/* 常驻强制验证;key 重挂即拉新挑战(PoW 后台自动求解,用户无感) */}
              <AltchaField
                key={altchaEpoch}
                challengeUrl="/api/portal/auth/captcha"
                onPayload={setAltchaPayload}
              />
            </div>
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
      <div style={{ position: 'absolute', bottom: 4, left: 0, right: 0 }}>
        <SiteFooter
          icpNumber={siteInfo.data?.icpNumber}
          policeNumber={siteInfo.data?.policeNumber}
          licensesHref="/open-source-licenses"
          tone="dark"
        />
      </div>
    </div>
  )
}
