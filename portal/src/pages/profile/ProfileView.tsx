import { apiErrorMessage } from '@shared/api/http'
import { portalKeys } from '@shared/api/queries'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Alert, Button, Card, Flex, Input, Space, Tag, Typography } from 'antd'
import { useState, type ReactNode } from 'react'
import { portalApi, type PortalProfile } from '../../api/portal'
import { PasswordPolicyHint } from '../../components/PasswordPolicyHint'
import { toast } from '../../stores/toast'

/** label 在上的字段包装(纯受控输入,非 rhf);required 给红色星号(对齐 Register.tsx)。 */
function Field({
  label,
  required,
  children,
}: {
  label: string
  required?: boolean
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
    </div>
  )
}

/** 我的信息:只读档案 + 展示性字段编辑 + 修改密码。 */
export function ProfileView() {
  const profile = useQuery({
    queryKey: portalKeys.profile(),
    queryFn: ({ signal }) => portalApi.auth.profile(signal),
  })
  if (profile.isPending) return <Typography.Text type="secondary">加载中…</Typography.Text>
  if (profile.isError || !profile.data)
    return (
      <Alert
        type="error"
        title="档案加载失败,请稍后重试"
        action={
          <Button size="small" onClick={() => void profile.refetch()}>
            重试
          </Button>
        }
      />
    )
  return <ProfileForm key={profile.data.id} profile={profile.data} />
}

function ProfileForm({ profile: p }: { profile: PortalProfile }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState({
    customerName: p.customerName ?? '',
    email: p.email ?? '',
    companyName: p.companyName ?? '',
    companyTaxNo: p.companyTaxNo ?? '',
    bio: p.bio ?? '',
  })
  const [pwd, setPwd] = useState({ oldPassword: '', newPassword: '', confirmPassword: '' })
  const [pwdError, setPwdError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: () =>
      portalApi.auth.updateProfile({
        customerName: form.customerName || undefined,
        email: form.email || undefined,
        companyName: form.companyName || undefined,
        companyTaxNo: form.companyTaxNo || undefined,
        bio: form.bio || undefined,
      }),
    onSuccess: (latest) => {
      toast.success('已保存')
      if (latest)
        setForm({
          customerName: latest.customerName ?? '',
          email: latest.email ?? '',
          companyName: latest.companyName ?? '',
          companyTaxNo: latest.companyTaxNo ?? '',
          bio: latest.bio ?? '',
        })
      void queryClient.invalidateQueries({ queryKey: portalKeys.profile() })
    },
  })

  const changePwd = useMutation({
    mutationFn: () =>
      portalApi.auth.changePassword({
        oldPassword: pwd.oldPassword,
        newPassword: pwd.newPassword,
      }),
    onSuccess: () => {
      // 服务端改密轮换 SecurityStamp,其他设备会话随之失效(与管理端口径一致)
      toast.success('密码已修改,其他设备的登录已失效')
      setPwd({ oldPassword: '', newPassword: '', confirmPassword: '' })
      setPwdError(null)
    },
    onError: (e) => setPwdError(apiErrorMessage(e, '修改失败,请重试')),
  })

  // 密码提交统一入口:一致性校验前置(setPwdError 直出,不进 mutation 经 apiErrorMessage
  // 落兜底文案);busy 期吞 Enter 隐式提交与按钮连点(P8)
  const submitPwd = () => {
    if (changePwd.isPending) return
    if (pwd.newPassword !== pwd.confirmPassword) {
      setPwdError('两次输入的密码不一致')
      return
    }
    setPwdError(null)
    void changePwd.mutateAsync()
  }

  return (
    <Flex vertical gap={16} style={{ maxWidth: 720, margin: '0 auto' }}>
      <Card size="small" styles={{ body: { padding: 16 } }}>
        <Typography.Title level={4} style={{ marginTop: 0 }}>
          我的信息
        </Typography.Title>
        <Space size={[4, 4]} wrap style={{ marginBottom: 12 }}>
          <Tag>登录名:{p.loginName}</Tag>
          <Tag>
            类型:{p.level === 'Enterprise' ? '企业' : p.level === 'Expert' ? '专家' : '个人'}
          </Tag>
          <Tag
            color={
              p.status === 'Approved' ? 'success' : p.status === 'Pending' ? 'warning' : 'error'
            }
          >
            状态:{p.status === 'Approved' ? '已通过' : p.status === 'Pending' ? '待审核' : '未通过'}
          </Tag>
        </Space>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (save.isPending) return
            void save.mutateAsync()
          }}
        >
          <Flex vertical gap={16}>
            <Flex gap={16}>
              <Field label="姓名">
                <Input
                  value={form.customerName}
                  onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                />
              </Field>
              <Field label="手机号">
                <Input value={p.mobilePhone} disabled />
              </Field>
            </Flex>
            <Flex gap={16}>
              <Field label="证件号码">
                <Input value={p.idCardNo || '—'} disabled />
              </Field>
              <Field label="邮箱">
                <Input
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </Field>
            </Flex>
            {p.level === 'Enterprise' && (
              <Flex gap={16}>
                <Field label="公司名称">
                  <Input
                    value={form.companyName}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  />
                </Field>
                <Field label="公司税号">
                  <Input
                    value={form.companyTaxNo}
                    onChange={(e) => setForm({ ...form, companyTaxNo: e.target.value })}
                  />
                </Field>
              </Flex>
            )}
            <Field label="简介">
              <Input.TextArea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
              />
            </Field>
            <Button
              type="primary"
              style={{ alignSelf: 'flex-end' }}
              disabled={save.isPending}
              onClick={() => void save.mutateAsync()}
            >
              {save.isPending ? '保存中…' : '保存'}
            </Button>
          </Flex>
        </form>
      </Card>

      <Card size="small" styles={{ body: { padding: 16 } }}>
        <Typography.Title level={4} style={{ marginTop: 0 }}>
          修改密码
        </Typography.Title>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submitPwd()
          }}
        >
          <Flex vertical gap={16}>
            <Flex gap={16}>
              <Field label="原密码" required>
                <Input.Password
                  value={pwd.oldPassword}
                  onChange={(e) => setPwd({ ...pwd, oldPassword: e.target.value })}
                />
              </Field>
              <Field label="新密码" required>
                <Input.Password
                  value={pwd.newPassword}
                  onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })}
                />
                {/* 强度全交服务端权威校验(密码方案批次 5),硬编码「8 位」旧文案由策略提示替代 */}
                <div style={{ marginTop: 4 }}>
                  <PasswordPolicyHint />
                </div>
              </Field>
              <Field label="确认新密码" required>
                <Input.Password
                  value={pwd.confirmPassword}
                  onChange={(e) => setPwd({ ...pwd, confirmPassword: e.target.value })}
                />
              </Field>
            </Flex>
            {pwdError && <Alert type="error" title={pwdError} />}
            <Button
              style={{ alignSelf: 'flex-end' }}
              disabled={changePwd.isPending}
              onClick={submitPwd}
            >
              {changePwd.isPending ? '提交中…' : '修改密码'}
            </Button>
          </Flex>
        </form>
      </Card>

      <div style={{ textAlign: 'center' }}>
        <Typography.Text type="secondary">
          查看申报进度?<Link to="/my-projects">前往我的申报</Link>
        </Typography.Text>
      </div>
    </Flex>
  )
}
