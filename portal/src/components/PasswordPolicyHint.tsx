import { portalKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { Typography } from 'antd'
import { portalApi } from '../api/portal'

/**
 * 口令策略提示(密码方案批次 5,决策 12):服务端权威 + 策略文案下发的前端消费点。
 * **与 web/src/components/PasswordPolicyHint.tsx 同构双份**——portal 是独立 SPA,
 * 不能跨端 import web 组件;文案改版须三处同步:本回退常量 / web 版回退常量 /
 * 服务端 PasswordPolicy.Describe()(server/XsBigData.Api/Infrastructure/PasswordPolicy.cs)。
 * 内置回退常量与服务端 Describe 逐字同文——策略端点拉取失败/测试未 mock 时提示也
 * 完整不空窗;拉取成功即以服务端文案覆盖显示(策略调整无需发版)。
 * 挂载点:门户注册页 / 我的信息改密卡。纯 antd 形态,门户刻意不引 echarts/signalr 重依赖。
 */

/** 回退常量:与服务端 PasswordPolicy.Describe() 及 web 版常量逐字同文。 */
export const PASSWORD_POLICY_FALLBACK =
  '密码长度需为 15-128 位(仅限英文大小写字母、数字与半角特殊字符,不得使用汉字等非 ASCII 字符),' +
  '且必须同时包含大写字母、小写字母、数字和特殊字符;' +
  '不得包含常见弱口令词、键盘图案、顺序/重复字符或管理员配置的单位缩写等违禁词。'

export function PasswordPolicyHint() {
  // 匿名端点:注册页(登录前)可直接查;失败静默落回退常量,不弹错不打扰
  const policy = useQuery({
    queryKey: portalKeys.passwordPolicy(),
    queryFn: ({ signal }) => portalApi.auth.passwordPolicy(signal),
    retry: false,
  })
  return (
    <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
      {policy.data?.description ?? PASSWORD_POLICY_FALLBACK}
    </Typography.Text>
  )
}
