import { valibotResolver } from '@hookform/resolvers/valibot'

import { apiErrorMessage } from '@shared/api/http'

import { AltchaField } from '@shared/components/AltchaField'

import { portalRegisterSchema, type PortalRegisterForm } from '@shared/schema/portal'

import { Link, useNavigate } from '@tanstack/react-router'

import { Alert, Button, Card, Flex, Input, Typography } from 'antd'

import { useState, type ReactNode } from 'react'

import { Controller, useForm, useWatch } from 'react-hook-form'

import { PasswordPolicyHint } from '../../components/PasswordPolicyHint'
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

/** 门户注册:注册成功 = 待审核;人机验证(ALTCHA)强制,失败后重挂换新挑战。 */
export function RegisterPage() {
  const navigate = useNavigate()
  const { register: registerAction } = usePortalAuthActions()
  const [error, setError] = useState<string | null>(null)
  // ALTCHA 人机验证(2026-10-04 替代图形验证码,强制):常驻控件自动求解
  const [altchaPayload, setAltchaPayload] = useState<string | null>(null)
  const [altchaEpoch, setAltchaEpoch] = useState(0)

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
    },
  })
  // 单字段订阅:render 期 watch() 会让整个表单任一键入都触发本组件重渲染
  const level = useWatch({ control, name: 'level' })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    // 强制人机验证:payload 未就绪前端先拦(后端必拒,文案一致兜底)
    if (!altchaPayload) {
      setError('请完成人机验证')
      return
    }
    try {
      await registerAction({
        level: values.level,
        loginName: values.loginName,
        password: values.password,
        altcha: altchaPayload,
        mobilePhone: values.mobilePhone,
        customerName: values.customerName || undefined,
        email: values.email || undefined,
        companyName: values.companyName || undefined,
        companyTaxNo: values.companyTaxNo || undefined,
        bio: values.bio || undefined,
      })
      void navigate({ to: '/login', state: { registered: true } })
    } catch (e) {
      setError(apiErrorMessage(e, '注册失败,请重试'))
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
                    <Input.Password
                      {...field}
                      autoComplete="new-password"
                      status={formState.errors.password ? 'error' : ''}
                    />
                  )}
                />
                {/* 强度全交服务端权威校验,前端仅提示策略(匿名端点 + 回退常量兜底) */}
                <div style={{ marginTop: 4 }}>
                  <PasswordPolicyHint />
                </div>
              </Field>
              <Field label="确认密码" required error={formState.errors.confirmPassword?.message}>
                <Controller
                  name="confirmPassword"
                  control={control}
                  render={({ field }) => (
                    <Input.Password
                      {...field}
                      autoComplete="new-password"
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
            <Field label="人机验证" required>
              {/* 常驻强制验证;key 重挂即拉新挑战(PoW 后台自动求解,用户无感) */}
              <AltchaField
                key={altchaEpoch}
                challengeUrl="/api/portal/auth/captcha"
                onPayload={setAltchaPayload}
              />
            </Field>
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
