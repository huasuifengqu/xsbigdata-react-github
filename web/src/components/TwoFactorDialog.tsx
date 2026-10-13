import type { TwoFactorSetup } from '@shared/api/contracts/guards/auth.guards'
import { ApiError, ApiErrorCode, apiErrorMessage } from '@shared/api/http'
import { authKeys } from '@shared/api/queries'
import { busyModalClose } from '@shared/utils/dialogClose'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Flex, Input, Modal, QRCode, Steps, Tag, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { authApi } from '../api/auth'
import { toast } from '../stores/toast'

/** 绑定票的前端判旧节拍:比服务端 5 分钟 TTL 提前 30s——宁可早换票,不让用户撞死胡同。 */
export const SETUP_EXPIRY_GUARD_MS = 4.5 * 60_000

/** setupTicket 铸造时刻对表:越过 4.5 分钟节拍即把 QRCode 打到 expired 态(换新票重扫)。 */
export const setupTicketExpired = (setupAt: number, now: number): boolean =>
  now - setupAt > SETUP_EXPIRY_GUARD_MS

/** 恢复码一次性展示:明文只在绑定成功的响应里存在,离开本视图即不可再看——
 * 展示态强调"现在保存",服务端只留摘要,没有"稍后再看"这回事。 */
function RecoveryCodesView({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  // 一键复制全部恢复码:生产端为 https 安全上下文,clipboard API 可用;
  // 失败形态(开发端 http 等)回退提示手动抄写,不阻断流程
  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      toast.success('已复制全部恢复码,请粘贴到安全的地方保存')
    } catch {
      toast.warning('复制失败,请手动抄写保存')
    }
  }
  return (
    <Flex vertical gap={12}>
      <Alert
        type="warning"
        title="请立即保存恢复码"
        description="这是恢复码唯一一次完整展示,关闭后将无法再次查看。每个恢复码只能使用一次,用于无法获取动态码时登录。请抄写到安全的地方保存。"
        showIcon
      />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 8,
          padding: 16,
          background: 'rgba(0,0,0,0.04)',
          borderRadius: 8,
          fontFamily: 'monospace',
          fontSize: 16,
        }}
      >
        {codes.map((c) => (
          <Typography.Text key={c} copyable={false}>
            {c}
          </Typography.Text>
        ))}
      </div>
      <Flex gap={8}>
        <Button onClick={() => void copyAll()}>复制全部</Button>
        <Button type="primary" onClick={onDone}>
          我已保存,完成绑定
        </Button>
      </Flex>
    </Flex>
  )
}

/** 两步验证弹窗(用户下拉入口,ChangePasswordDialog 同款挂载模式):打开即查 status 分两态——
 * 未启用 → 绑定向导(antd Steps:扫码/验证动态码/恢复码一次性展示;验证步须输入当前登录密码,
 * 审查修复 M-1:确认即绑定生效,复验密码防被劫会话无凭据换因子,与关闭侧同款闸);
 * 已启用 → 状态展示 + 关闭表单(验当前登录密码,防会话被劫后一键拆除)。
 * setupTicket 是 5 分钟一次性绑定会话:前端按 4.5 分钟节拍判旧,到期把 QRCode 打到
 * expired 态,onRefresh 原位重铸;confirm 撞信封机器码 TwoFactorSetupSessionInvalid
 * 同样原位重铸,不停死胡同。绑定/关闭成功后回刷 status 查询;向导对服务端"已启用即拒"
 * (防双标签页陈旧态)的拒绝文案原样透出并回刷状态。 */
export function TwoFactorDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [step, setStep] = useState(0)
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null)
  // setupTicket 的 5 分钟 TTL 由前端对表展示:节拍留 15s 检查、提前 30s 判旧
  const [setupAt, setSetupAt] = useState(0)
  const [nowTick, setNowTick] = useState(0)
  const [code, setCode] = useState('')
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null)
  const [password, setPassword] = useState('')
  const [disableError, setDisableError] = useState<string | null>(null)
  // 绑定确认步的登录密码(与关闭侧的 password 分开记:两个表单互不串台)
  const [bindPassword, setBindPassword] = useState('')

  // 打开才查状态(挂载常驻:入口在下拉菜单里,关闭只翻 open)
  const statusQuery = useQuery({
    queryKey: authKeys.twoFactorStatus(),
    queryFn: ({ signal }) => authApi.twoFactorStatus(signal),
    enabled: open,
  })
  const enabled = statusQuery.data?.enabled === true

  const refreshStatus = () =>
    void queryClient.invalidateQueries({ queryKey: authKeys.twoFactorStatus() })

  const beginMutation = useMutation({
    mutationFn: () => authApi.twoFactorSetup(),
    onSuccess: (s) => {
      setSetup(s)
      setStep(0)
      setSetupAt(Date.now())
      setNowTick(Date.now())
      setCode('')
      setBindPassword('')
      setConfirmError(null)
      setRecoveryCodes(null)
    },
    // 双标签页竞态兜底:另一标签页可能已把两步验证开启,本标签页还停在"未启用"的
    // 旧状态上——服务端按"已启用即拒 setup"守住无凭据覆盖的口子后,这里回刷状态
    // 纠正界面(错误文案由 isError 分支原样透出)
    onError: () => refreshStatus(),
  })

  const confirmMutation = useMutation({
    mutationFn: (v: { setupTicket: string; code: string; password: string }) =>
      authApi.twoFactorConfirm(v.setupTicket, v.code, v.password),
    onSuccess: (r) => {
      setRecoveryCodes(r.recoveryCodes)
      setStep(2)
      refreshStatus()
    },
    onError: (e) => {
      // 绑定会话已死(过期/已消费)按信封机器码原位换新票(QRCode 重新生成),不靠中文文案子串判分支
      if (e instanceof ApiError && e.code === ApiErrorCode.TwoFactorSetupSessionInvalid) {
        beginMutation.mutate()
        return
      }
      setConfirmError(apiErrorMessage(e, '绑定确认失败,请核对登录密码与动态码后重试'))
    },
  })

  const disableMutation = useMutation({
    mutationFn: () => authApi.twoFactorDisable(password),
    onSuccess: () => {
      toast.success('两步验证已关闭,下次登录仅需密码')
      setPassword('')
      setDisableError(null)
      refreshStatus()
    },
    onError: (e) => setDisableError(apiErrorMessage(e, '关闭失败,请重试')),
  })

  // setupTicket 节拍对表:/setup 在场才起 interval,15s 一跳推 nowTick
  useEffect(() => {
    if (!setup) return
    const timer = window.setInterval(() => setNowTick(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [setup])
  const setupExpired = setup !== null && setupAt > 0 && setupTicketExpired(setupAt, nowTick)

  // 打开且状态确认未启用后铸一次绑定会话(不挂动画回调:afterOpenChange 要等过渡终值,
  // 慢且在测试环境不触发);已启用不铸——不给重绑闸白撞的机会。
  // 审查修复 M-R1:依赖取解构出的 beginSetup(= beginMutation.mutate,v5 经 useCallback
  // 固化的稳定引用)而非 mutation result 对象——result 本体每次渲染都是新对象,进依赖只会
  // 空转重跑;改后 effect 只随 open/enabled 真实翻转重跑。beginTried 守卫保留:与依赖稳定
  // 性无关,防的是 dev StrictMode 下 effect 双调(同实例 ref 存活)造成的重复铸票请求。
  const { mutate: beginSetup } = beginMutation
  const beginTried = useRef(false)
  useEffect(() => {
    if (!open) {
      beginTried.current = false
      return
    }
    if (enabled === false && !beginTried.current) {
      beginTried.current = true
      beginSetup()
    }
  }, [open, enabled, beginSetup])

  const close = () => {
    // 关闭即弃置一切在途状态:setupTicket/已输的码/密码/恢复码不留到下一次打开
    // (destroyOnHidden 也会在隐藏后卸载内容,这里把 state 先清干净)
    setSetup(null)
    setStep(0)
    setCode('')
    setConfirmError(null)
    setRecoveryCodes(null)
    setPassword('')
    setBindPassword('')
    setDisableError(null)
    beginTried.current = false
    onClose()
  }

  const busy =
    statusQuery.isPending ||
    beginMutation.isPending ||
    confirmMutation.isPending ||
    disableMutation.isPending

  return (
    <Modal
      title="两步验证"
      open={open}
      onCancel={close}
      footer={null}
      width={520}
      destroyOnHidden
      {...busyModalClose(busy)}
    >
      {statusQuery.isPending ? (
        <Typography.Text type="secondary">正在加载两步验证状态…</Typography.Text>
      ) : statusQuery.isError ? (
        <Flex vertical gap={12}>
          <Alert
            type="error"
            title="两步验证状态加载失败"
            description={apiErrorMessage(statusQuery.error, '请稍后重试')}
          />
          <Button onClick={() => void statusQuery.refetch()}>重试</Button>
        </Flex>
      ) : enabled ? (
        <Flex vertical gap={12}>
          <Flex align="center" gap={8}>
            <Typography.Text strong>两步验证已开启</Typography.Text>
            <Tag color="success">已开启</Tag>
          </Flex>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
            开启后,密码登录需额外输入认证器中的 6 位动态码。关闭后登录仅需密码;
            如需再次开启,须重新扫码绑定并生成新的恢复码。
          </Typography.Paragraph>
          <div>
            <Typography.Text>请输入当前登录密码确认身份:</Typography.Text>
            <Input.Password
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              aria-label="当前登录密码"
              style={{ width: '100%', marginTop: 4 }}
            />
          </div>
          {disableError && (
            <Typography.Text type="danger" role="alert">
              {disableError}
            </Typography.Text>
          )}
          <Button
            danger
            disabled={!password || disableMutation.isPending}
            loading={disableMutation.isPending}
            onClick={() => disableMutation.mutate()}
          >
            确认关闭
          </Button>
        </Flex>
      ) : (
        <div>
          <Steps
            size="small"
            current={recoveryCodes ? 2 : step}
            items={[{ title: '扫码' }, { title: '验证' }, { title: '保存恢复码' }]}
            style={{ marginBlockEnd: 16 }}
          />
          {beginMutation.isPending ? (
            <Typography.Text type="secondary">正在生成绑定信息…</Typography.Text>
          ) : beginMutation.isError ? (
            <Flex vertical gap={12}>
              <Alert
                type="error"
                title={apiErrorMessage(beginMutation.error, '绑定信息生成失败,请重试')}
              />
              <Button onClick={() => beginMutation.mutate()}>重试</Button>
            </Flex>
          ) : recoveryCodes ? (
            <RecoveryCodesView codes={recoveryCodes} onDone={close} />
          ) : setup ? (
            step === 0 ? (
              <Flex vertical align="center" gap={12}>
                <Typography.Text type="secondary">
                  使用任意认证器 App(如 Google Authenticator、Microsoft Authenticator)扫码:
                </Typography.Text>
                <QRCode
                  value={setup.otpauthUri}
                  size={220}
                  status={setupExpired ? 'expired' : 'active'}
                  onRefresh={() => beginMutation.mutate()}
                />
                <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
                  无法扫码?在认证器中手工录入密钥:
                </Typography.Paragraph>
                <Typography.Text copyable style={{ fontFamily: 'monospace' }}>
                  {setup.secretBase32}
                </Typography.Text>
                <Button
                  type="primary"
                  onClick={() => {
                    setConfirmError(null)
                    setStep(1)
                  }}
                >
                  下一步
                </Button>
              </Flex>
            ) : (
              <Flex vertical gap={12}>
                <Typography.Text>请输入当前登录密码确认身份:</Typography.Text>
                <Input.Password
                  value={bindPassword}
                  onChange={(e) => setBindPassword(e.target.value)}
                  autoComplete="current-password"
                  aria-label="登录密码"
                  style={{ width: '100%' }}
                />
                <Typography.Text>请输入认证器中当前显示的 6 位动态码完成绑定:</Typography.Text>
                <Input.OTP
                  length={6}
                  value={code}
                  onChange={setCode}
                  autoComplete="one-time-code"
                  aria-label="动态码"
                />
                {confirmError && <Typography.Text type="danger">{confirmError}</Typography.Text>}
                <Flex gap={8}>
                  <Button
                    onClick={() => {
                      setConfirmError(null)
                      setStep(0)
                    }}
                  >
                    上一步
                  </Button>
                  <Button
                    type="primary"
                    disabled={code.length !== 6 || !bindPassword || confirmMutation.isPending}
                    loading={confirmMutation.isPending}
                    onClick={() =>
                      confirmMutation.mutate({
                        setupTicket: setup.setupTicket,
                        code,
                        password: bindPassword,
                      })
                    }
                  >
                    确认开启
                  </Button>
                </Flex>
              </Flex>
            )
          ) : null}
        </div>
      )}
    </Modal>
  )
}
