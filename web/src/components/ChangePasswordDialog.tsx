import { valibotResolver } from '@hookform/resolvers/valibot'
import { apiErrorMessage } from '@shared/api/http'
import { adminChangePwdSchema, type AdminChangePwdForm } from '@shared/schema/auth'
import { busyModalClose } from '@shared/utils/dialogClose'
import { Alert, Flex, Input, Modal, Typography } from 'antd'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { authApi } from '../api/auth'
import { toast } from '../stores/toast'
import { PasswordPolicyHint } from './PasswordPolicyHint'

/** 顶栏自助改密弹窗(2026-09-28 B7):旧密码校验 + 统一强度策略;服务端轮换安全戳后
 * 换发新票据,本会话无感续用,其他设备会话随之失效。 */
export function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const { control, handleSubmit, formState, reset } = useForm<AdminChangePwdForm>({
    resolver: valibotResolver(adminChangePwdSchema),
    defaultValues: { oldPassword: '', password: '', confirm: '' },
  })

  const close = () => {
    reset()
    setError(null)
    onClose()
  }

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    try {
      await authApi.changePassword(values.oldPassword, values.password)
      toast.success('密码已修改,其他设备的登录已失效')
      close()
    } catch (e) {
      setError(apiErrorMessage(e, '修改失败,请重试'))
    }
  })

  return (
    <Modal
      title="修改密码"
      open={open}
      onCancel={close}
      onOk={() => void onSubmit()}
      okText="确定"
      cancelText="取消"
      okButtonProps={{ loading: formState.isSubmitting }}
      destroyOnHidden
      {...busyModalClose(formState.isSubmitting)}
    >
      <form onSubmit={() => void onSubmit()} noValidate>
        <Flex vertical gap={12}>
          {error && <Alert type="error" title={error} />}
          <div>
            <Typography.Text>原密码</Typography.Text>
            <Controller
              name="oldPassword"
              control={control}
              render={({ field }) => (
                <Input.Password
                  {...field}
                  autoComplete="current-password"
                  status={formState.errors.oldPassword ? 'error' : ''}
                  style={{ width: '100%', marginTop: 4 }}
                />
              )}
            />
            {formState.errors.oldPassword && (
              <Typography.Text type="danger" style={{ fontSize: 12 }}>
                {formState.errors.oldPassword.message}
              </Typography.Text>
            )}
          </div>
          <div>
            <Typography.Text>新密码</Typography.Text>
            <Controller
              name="password"
              control={control}
              render={({ field }) => (
                <Input.Password
                  {...field}
                  autoComplete="new-password"
                  status={formState.errors.password ? 'error' : ''}
                  style={{ width: '100%', marginTop: 4 }}
                />
              )}
            />
            {formState.errors.password && (
              <Typography.Text type="danger" style={{ fontSize: 12 }}>
                {formState.errors.password.message}
              </Typography.Text>
            )}
            <div style={{ marginTop: 4 }}>
              <PasswordPolicyHint />
            </div>
          </div>
          <div>
            <Typography.Text>确认新密码</Typography.Text>
            <Controller
              name="confirm"
              control={control}
              render={({ field }) => (
                <Input.Password
                  {...field}
                  autoComplete="new-password"
                  status={formState.errors.confirm ? 'error' : ''}
                  style={{ width: '100%', marginTop: 4 }}
                />
              )}
            />
            {formState.errors.confirm && (
              <Typography.Text type="danger" style={{ fontSize: 12 }}>
                {formState.errors.confirm.message}
              </Typography.Text>
            )}
          </div>
        </Flex>
      </form>
    </Modal>
  )
}
