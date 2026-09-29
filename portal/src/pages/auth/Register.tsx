import { valibotResolver } from '@hookform/resolvers/valibot'

import { apiErrorMessage } from '@shared/api/http'

import { portalRegisterSchema, type PortalRegisterForm } from '@shared/schema/portal'

import { keyActivator } from '@shared/utils/a11y'

import { Alert, Button, Card, Flex, Input, Typography } from 'antd'

import { useEffect, useState, type ReactNode } from 'react'

import { Controller, useForm, useWatch } from 'react-hook-form'

import { Link, useNavigate } from 'react-router'

import { portalApi, type CaptchaChallenge } from '../../api/portal'

import { usePortalAuthActions } from '../../hooks/usePortalAuthActions'

/** label 在上的字段包装(antd 输入控件 + rhf 错误文案自渲染)。 */
function Field({
  label,
  required,
  error,
  children,
}: {
  label: string
  required?: boolean
  error?: string | undefined
  children: ReactNode
}) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ marginBottom: 4 }}>
        <Typography.Text>
          {label}
          {required && <span style={{ color: '#ff4d4f' }}> *</span>}
        </Typography.Text>
      </div>
      {children}
      {error && (
        <div role="alert" style={{ marginTop: 2 }}>
          <Typography.Text type="danger">{error}</Typography.Text>
        </div>
      )}
    </div>
  )
}

/** 门户注册:注册成功 = 待审核;失败须刷新验证码。 */
export function RegisterPage() {
  const navigate = useNavigate()
  const { register: registerAction } = usePortalAuthActions()
  const [captcha, setCaptcha] = useState<CaptchaChallenge | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refreshCaptcha = () => {
    void portalApi.auth
      .captcha()
      .then(setCaptcha)
      .catch(() => setCaptcha(null))
  }
  useEffect(() => {
    refreshCaptcha()
  }, [])

  // Controller 受控接线:register 直展依赖 ref.value 读值,antd Input 的 ref 是命令式
  // 句柄而非 DOM 元素,会把键入值刷成 undefined
  const { control, handleSubmit, setValue, formState } = useForm<PortalRegisterForm>({
    resolver: valibotResolver(portalRegisterSchema),
    defaultValues: {
      level: 'Personal',
      loginName: '',
      password: '',
      confirmPassword: '',
      customerName: '',
      mobilePhone: '',
      email: '',
      companyName: '',
      companyTaxNo: '',
      bio: '',
      captchaCode: '',
    },
  })
  // 单字段订阅:render 期 watch() 会让整个表单任一键入都触发本组件重渲染
  const level = useWatch({ control, name: 'level' })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    if (!captcha) {
      setError('验证码未加载,请刷新重试')
      return
    }
    try {
      await registerAction({
        level: values.level,
        loginName: values.loginName,
        password: values.password,
        captchaId: captcha.captchaId,
        captchaCode: values.captchaCode,
        mobilePhone: values.mobilePhone,
        customerName: values.customerName || undefined,
        email: values.email || undefined,
        companyName: values.companyName || undefined,
        companyTaxNo: values.companyTaxNo || undefined,
        bio: values.bio || undefined,
      })
      void navigate('/login', { state: { registered: true } })
    } catch (e) {
      setError(apiErrorMessage(e, '注册失败,请重试'))
      refreshCaptcha()
    }
  })

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        background: '#0b2530',
        padding: '48px 16px',
      }}
    >
      <Card
        style={{ width: 560, maxWidth: '100%', background: 'rgba(255,255,255,0.96)' }}
        styles={{ body: { padding: 32 } }}
      >
        <Typography.Title level={4} style={{ textAlign: 'center', marginTop: 0, marginBottom: 16 }}>
          注册账号
        </Typography.Title>
        <form noValidate onSubmit={onSubmit}>
          <Flex vertical gap={16}>
            <Flex gap={8}>
              {/* 专家身份经管理端审核授予(2026-09-28 A1),注册只收个人/企业 */}
              {(['Personal', 'Enterprise'] as const).map((lv) => (
                <Button
                  key={lv}
                  size="small"
                  type={level === lv ? 'primary' : 'default'}
                  onClick={() => setValue('level', lv)}
                >
                  {lv === 'Personal' ? '个人' : '企业'}
                </Button>
              ))}
            </Flex>
            <Flex gap={16}>
              <Field label="登录名" required error={formState.errors.loginName?.message}>
                <Controller
                  name="loginName"
                  control={control}
                  render={({ field }) => (
                    <Input {...field} status={formState.errors.loginName ? 'error' : ''} />
                  )}
                />
              </Field>
              <Field label="手机号" required error={formState.errors.mobilePhone?.message}>
                <Controller
                  name="mobilePhone"
                  control={control}
                  render={({ field }) => (
                    <Input {...field} status={formState.errors.mobilePhone ? 'error' : ''} />
                  )}
                />
              </Field>
            </Flex>
            <Flex gap={16}>
              <Field label="密码" required error={formState.errors.password?.message}>
                <Controller
                  name="password"
                  control={control}
                  render={({ field }) => (
                    <Input.Password {...field} status={formState.errors.password ? 'error' : ''} />
                  )}
                />
              </Field>
              <Field label="确认密码" required error={formState.errors.confirmPassword?.message}>
                <Controller
                  name="confirmPassword"
                  control={control}
                  render={({ field }) => (
                    <Input.Password
                      {...field}
                      status={formState.errors.confirmPassword ? 'error' : ''}
                    />
                  )}
                />
              </Field>
            </Flex>
            <Flex gap={16}>
              <Field label="姓名(选填)">
                <Controller
                  name="customerName"
                  control={control}
                  render={({ field }) => <Input {...field} />}
                />
              </Field>
              <Field label="邮箱(选填)" error={formState.errors.email?.message}>
                <Controller
                  name="email"
                  control={control}
                  render={({ field }) => (
                    <Input {...field} status={formState.errors.email ? 'error' : ''} />
                  )}
                />
              </Field>
            </Flex>
            <Flex gap={16}>
              <Field label="公司名称" error={formState.errors.companyName?.message}>
                <Controller
                  name="companyName"
                  control={control}
                  render={({ field }) => (
                    <Input {...field} status={formState.errors.companyName ? 'error' : ''} />
                  )}
                />
              </Field>
              <Field label="公司税号" error={formState.errors.companyTaxNo?.message}>
                <Controller
                  name="companyTaxNo"
                  control={control}
                  render={({ field }) => (
                    <Input {...field} status={formState.errors.companyTaxNo ? 'error' : ''} />
                  )}
                />
              </Field>
            </Flex>
            <Field label="简介(选填)">
              <Controller
                name="bio"
                control={control}
                render={({ field }) => <Input.TextArea {...field} rows={3} maxLength={1024} />}
              />
            </Field>
            <Flex align="center" gap={8}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Field label="验证码" required error={formState.errors.captchaCode?.message}>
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
                </Field>
              </div>
              <div
                role="button"
                tabIndex={0}
                onClick={() => refreshCaptcha()}
                onKeyDown={keyActivator(() => refreshCaptcha())}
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
                {captcha ? (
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
            <div>
              <Button type="primary" htmlType="submit" disabled={formState.isSubmitting}>
                {formState.isSubmitting ? '提交中…' : '注 册'}
              </Button>
            </div>
            <div style={{ textAlign: 'center' }}>
              <Typography.Text>
                已有账号?<Link to="/login">去登录</Link>
              </Typography.Text>
            </div>
          </Flex>
        </form>
      </Card>
    </div>
  )
}
