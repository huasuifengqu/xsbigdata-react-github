import { valibotResolver } from '@hookform/resolvers/valibot'

import { apiErrorMessage } from '@shared/api/http'

import { adminSetupSchema, type AdminSetupForm } from '@shared/schema/auth'

import { Alert, Button, Card, Flex, Input, Typography } from 'antd'

import { useState } from 'react'

import { Controller, useForm } from 'react-hook-form'

import { PasswordPolicyHint } from '../../components/PasswordPolicyHint'
import { useAuthActions } from '../../hooks/useAuthActions'

/**
 * 首次运行初始化:为 bootstrap admin 设置密码,成功即建立会话并整页进站。
 * 正常运行期手输 /setup 无害——设置接口只对"admin 尚未设置密码"状态生效。
 */
export function SetupPage() {
  const { setup } = useAuthActions()
  const [error, setError] = useState<string | null>(null)
  // Controller 受控接线:register 直展依赖 ref.value 读值,antd Input 的 ref 是命令式句柄,
  // 会把键入值刷成 undefined
  const { control, handleSubmit, formState } = useForm<AdminSetupForm>({
    resolver: valibotResolver(adminSetupSchema),
    defaultValues: { password: '', confirm: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    try {
      await setup(values.password)
    } catch (e) {
      setError(apiErrorMessage(e, '初始化失败,请重试'))
    }
  })

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'url(/img/login/BG.avif) center / cover no-repeat',
      }}
    >
      <Card
        style={{
          width: 400,
          maxWidth: '100%',
          background: 'rgba(255,255,255,0.9)',
          backdropFilter: 'blur(6px)',
        }}
        styles={{ body: { padding: 32 } }}
      >
        <Typography.Title level={3} style={{ textAlign: 'center', marginBottom: 8 }}>
          系统初始化
        </Typography.Title>
        <Typography.Paragraph type="secondary" style={{ textAlign: 'center', marginBottom: 24 }}>
          首次运行:请为内置管理员账号 admin 设置登录密码
        </Typography.Paragraph>
        <form onSubmit={onSubmit} noValidate>
          <Flex vertical gap={16}>
            <div>
              <div style={{ marginBottom: 4 }}>
                <Typography.Text>管理员密码</Typography.Text>
              </div>
              <Controller
                name="password"
                control={control}
                render={({ field }) => (
                  <Input.Password
                    {...field}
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
              {/* 首启页在登录前,Hint 走匿名策略端点 + 回退常量兜底 */}
              <div style={{ marginTop: 4 }}>
                <PasswordPolicyHint />
              </div>
            </div>
            <div>
              <div style={{ marginBottom: 4 }}>
                <Typography.Text>确认密码</Typography.Text>
              </div>
              <Controller
                name="confirm"
                control={control}
                render={({ field }) => (
                  <Input.Password
                    {...field}
                    status={formState.errors.confirm ? 'error' : ''}
                    style={{ width: '100%' }}
                  />
                )}
              />
              {formState.errors.confirm && (
                <div role="alert" style={{ marginTop: 2 }}>
                  <Typography.Text type="danger">
                    {formState.errors.confirm.message}
                  </Typography.Text>
                </div>
              )}
            </div>
            {error && <Alert type="error" title={error} />}
            <Button type="primary" htmlType="submit" block disabled={formState.isSubmitting}>
              {formState.isSubmitting ? '保存中…' : '保存并进入系统'}
            </Button>
          </Flex>
        </form>
      </Card>
    </div>
  )
}
