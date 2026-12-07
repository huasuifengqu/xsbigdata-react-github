import { valibotResolver } from '@hookform/resolvers/valibot'
import { ApiError, ApiErrorCode, apiErrorMessage } from '@shared/api/http'
import { authKeys, portalKeys } from '@shared/api/queries'
import { firstNavPath } from '@shared/api/types'
import { AltchaField } from '@shared/components/AltchaField'
import { SiteFooter } from '@shared/components/SiteFooter'
import { safeRedirect } from '@shared/effects/sessionRedirect'
import { adminLoginSchema, type AdminLoginForm } from '@shared/schema/auth'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Alert, Button, Card, Flex, Input, Typography } from 'antd'
import { useEffect, useState, type ReactNode } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { authApi } from '../../api/auth'
import { siteApi } from '../../api/site'
import { useAuthActions } from '../../hooks/useAuthActions'
import { useAuthStore } from '../../stores/auth'

/**
 * 二步验证态:密码关已过但登录未成立(Cookie 未签发),收码(动态码/恢复码二选一)后
 * 经 useAuthActions.twoFactorVerify 收口。票据只在 React state 里(不落盘),
 * 刷新即回密码步重新走一遍——服务端票据本就 5 分钟短命。
 * 形态本地闸与 TwoFactorDialog 向导同口径:服务端才是真判定,这里只挡
 * "半成品码白烧票据失败额度"——TOTP 必须整 6 位数字;恢复码按规范化后的
 * 最短形态拦明显没输完的(≥8 字符)。无倒计时无重发(TOTP 常驻滚动)。
 */
function TwoFactorStep({
  busy,
  error,
  onVerify,
  onBack,
}: {
  busy: boolean
  error: string | null
  onVerify: (code: string) => Promise<void>
  onBack: () => void
}) {
  const [code, setCode] = useState('')
  const [recoveryMode, setRecoveryMode] = useState(false)

  // 模式切换即清码:两模式的码形态互斥,残留值既过不了对侧本地闸也不该作二次材料
  const toggle = () => {
    setRecoveryMode((m) => !m)
    setCode('')
  }

  const codeReady = recoveryMode ? code.trim().length >= 8 : /^\d{6}$/.test(code)

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (busy || !codeReady) return
        // 尝试后即清码:失败码不作二次提交材料(同码防重放也不会放行),成功则随卸载消失
        void onVerify(code).then(() => setCode(''))
      }}
      noValidate
    >
      <Flex vertical gap={16}>
        <Typography.Text strong style={{ fontSize: 18 }}>
          两步验证
        </Typography.Text>
        <Typography.Text type="secondary">
          {recoveryMode
            ? '请输入一组未使用过的恢复码(形如 XXXX-XXXX-XXXX-XXXX)'
            : '请输入认证器中当前的 6 位动态码'}
        </Typography.Text>
        {recoveryMode ? (
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="XXXX-XXXX-XXXX-XXXX"
            autoComplete="off"
            aria-label="恢复码"
          />
        ) : (
          <Input.OTP
            length={6}
            value={code}
            onChange={setCode}
            autoComplete="one-time-code"
            aria-label="动态码"
          />
        )}
        <Button type="primary" htmlType="submit" block loading={busy} disabled={!codeReady}>
          验证并登录
        </Button>
        {error && <Alert type="error" title={error} />}
        <Flex justify="space-between">
          <Button type="link" size="small" onClick={toggle} disabled={busy}>
            {recoveryMode ? '使用动态码' : '使用恢复码'}
          </Button>
          <Button type="link" size="small" onClick={onBack} disabled={busy}>
            返回重新登录
          </Button>
        </Flex>
      </Flex>
    </form>
  )
}

/** 管理端登录页:首次运行(required)自动转 /setup;密码关过后直登或原位切二步态;
 * 成功后回跳 redirect 或首个可见菜单页。 */
export function LoginPage() {
  const navigate = useNavigate()
  // redirect/reason 经 /login 路由的 validateSearch(loginSearchSchema)类型化解析:
  // redirect 缺失为 undefined(地址栏裸路径),脏值回落 ''由 safeRedirect 白名单拒绝;
  // reason 仅认 sessionRedirect 401 跳转附带的 'expired',脏值已剥成 undefined
  const { redirect, reason } = useSearch({ from: '/login' })
  // 会话失效回跳横幅(#5):顶部警示,首次成功登录/路由变化自然消失,无需清理逻辑
  const expiredBanner =
    reason === 'expired' ? <Alert type="warning" title="登录已过期,请重新登录" /> : null
  const { login, twoFactorVerify } = useAuthActions()
  const navItems = useAuthStore((s) => s.navItems)
  const [error, setError] = useState<string | null>(null)
  // 渐进人机验证(ALTCHA PoW,2026-10-04 替代图形验证码;B5 语义保留):首次登录失败后
  // 即展示控件,与后端"失败达阈值强制校验"配套——后端在失败次数 < 3 时不校验(带 payload
  // 提交亦会正常消费),达到阈值后缺失/无效即拒。二步态不挂 ALTCHA:票据已绑定"密码关
  // 已过 + 通过当次 ALTCHA 闸",验码面由服务端限流 + 用户级失败预算闸封住
  const [altchaRequired, setAltchaRequired] = useState(false)
  const [altchaPayload, setAltchaPayload] = useState<string | null>(null)
  // 失败后换新挑战的重挂键:旧 payload 已被服务端 nonce 一次性消费,重挂拉新题最确定
  const [altchaEpoch, setAltchaEpoch] = useState(0)
  // 非空 = 服务端已判定需两步验证(密码正确性已被证明);值即服务端铸造的一次性收码票据。
  // 与 ALTCHA 三态互斥呈现:二步态下密码表单整体退场
  const [twoFactorTicket, setTwoFactorTicket] = useState<string | null>(null)
  const [verifyBusy, setVerifyBusy] = useState(false)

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

  // 回密码步:清票据与在途验证态,ALTCHA 三态一并复位(重新登录的密码关重新走,
  // 渐进验证在下次失败后才再次强制;epoch 自增让 AltchaField 重挂拉新挑战)
  const backToPassword = (message: string | null) => {
    setTwoFactorTicket(null)
    setVerifyBusy(false)
    setAltchaRequired(false)
    setAltchaPayload(null)
    setAltchaEpoch((n) => n + 1)
    setError(message)
  }

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    // 渐进要求的验证未完成时前端先拦(免一次必败请求);真达阈值时后端同文案兜底
    if (altchaRequired && !altchaPayload) {
      setError('请完成人机验证')
      return
    }
    try {
      const outcome = await login(values.username, values.password, altchaPayload ?? undefined)
      // 二步态:登录未成立,原位切换并等待收码(不探测身份、不再有其它 IO)
      if (outcome.kind === 'two-factor') {
        setError(null)
        setTwoFactorTicket(outcome.ticket)
        return
      }
      void navigate({
        to: safeRedirect(redirect) ?? firstNavPath(navItems) ?? '/',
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

  // 二步态收码:成功即完整登录,走与直登相同的 redirect/firstNavPath 落地;
  // 票据死透(过期/失败作废/账号态已变)按信封机器码回密码步重走——留在这只会反复撞墙,
  // 文案中性不透出具体原因
  const onVerify = async (code: string): Promise<void> => {
    if (verifyBusy || !twoFactorTicket) return
    setError(null)
    setVerifyBusy(true)
    try {
      await twoFactorVerify(twoFactorTicket, code)
      void navigate({
        to: safeRedirect(redirect) ?? firstNavPath(navItems) ?? '/',
        replace: true,
      })
    } catch (e) {
      if (e instanceof ApiError && e.code === ApiErrorCode.TwoFactorTicketInvalid) {
        backToPassword('登录验证已失效,请重新登录')
        return
      }
      setError(apiErrorMessage(e, '验证失败,请重试'))
    } finally {
      setVerifyBusy(false)
    }
  }

  // 首次运行转设置页:导航由上方 effect 落位,此处保证转场窗口不闪登录表单
  // (旧 <Navigate> 的渲染形态同为 null;TanStack 的组件式 Navigate 以 props 对象
  // 身份去重,转场异步窗口内会被每帧重渲染无限重启,弃用)
  if (setupRequired) return null
  if (twoFactorTicket)
    return (
      <LoginShell banner={expiredBanner}>
        <TwoFactorStep
          busy={verifyBusy}
          error={error}
          onVerify={onVerify}
          onBack={() => backToPassword(null)}
        />
      </LoginShell>
    )

  return (
    <LoginShell banner={expiredBanner}>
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
                <Typography.Text type="danger">{formState.errors.username.message}</Typography.Text>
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
                <Typography.Text type="danger">{formState.errors.password.message}</Typography.Text>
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
    </LoginShell>
  )
}

/** 登录卡片外壳(背景/品牌区/标题在两态间共用):密码步与二步态只替换卡内表单区;
 * banner 为可选顶部提示位(会话失效横幅等),两态共用同位。
 * 品牌区 md 以下隐藏改由 .login-brand 的 CSS 断点承担(见 global.css),不再走 Grid.useBreakpoint。 */
function LoginShell({ banner, children }: { banner?: ReactNode; children: ReactNode }) {
  // 登录页页脚(2026-11 评审:管理端此前只有门户挂了备案页脚):匿名公开端点,失败静默
  const siteInfo = useQuery({
    queryKey: portalKeys.siteInfo(),
    queryFn: ({ signal }) => siteApi.info(signal),
    staleTime: 30 * 60 * 1000,
    retry: false,
  })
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
        // 页脚绝对定位锚点
        position: 'relative',
        // 登录页背景(锡山田园实景)
        background: 'url(/img/login/BG.avif) center / cover no-repeat',
      }}
    >
      {/* md 以下隐藏左侧品牌区(显隐断点由 .login-brand 的 CSS @media 承担) */}
      <div className="login-brand">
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
        {banner}
        {children}
      </Card>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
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
