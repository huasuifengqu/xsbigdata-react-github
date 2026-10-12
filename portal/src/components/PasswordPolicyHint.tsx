import { portalKeys } from '@shared/api/queries'
import { PASSWORD_POLICY_HINT_FALLBACK } from '@shared/domain/passwordPolicy'
import { useQuery } from '@tanstack/react-query'
import { Typography } from 'antd'
import { portalApi } from '../api/portal'

/**
 * 口令策略提示(密码方案批次 5,决策 12):服务端权威 + 策略文案下发的前端消费点。
 * 回退常量单源在 @shared/domain/passwordPolicy(双端共用,原两端各一份常量已收敛),
 * 文案与 server PasswordPolicy.Describe() 保持同步(双端常量已单源)——策略端点拉取
 * 失败/测试未 mock 时提示也完整不空窗;拉取成功即以服务端文案覆盖显示(策略调整无需发版)。
 * 挂载点:门户注册页 / 我的信息改密卡。纯 antd 形态,门户刻意不引 echarts/signalr 重依赖。
 */

export function PasswordPolicyHint() {
  // 匿名端点:注册页(登录前)可直接查;失败静默落回退常量,不弹错不打扰
  const policy = useQuery({
    queryKey: portalKeys.passwordPolicy(),
    queryFn: ({ signal }) => portalApi.auth.passwordPolicy(signal),
    retry: false,
  })
  return (
    <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
      {policy.data?.description ?? PASSWORD_POLICY_HINT_FALLBACK}
    </Typography.Text>
  )
}
