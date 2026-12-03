import { Link } from '@tanstack/react-router'
import { Flex } from 'antd'

/** 备案查询入口(官方站点):ICP 备案与公安联网备案均按监管要求回链。 */
const ICP_QUERY_URL = 'https://beian.miit.gov.cn/'
const POLICE_QUERY_URL = 'https://beian.mps.gov.cn/#/query/webSearch?code='

type SiteFooterProps = {
  /** 形如 "苏ICP备XXXXXXXX号-1";空值 = 未填写,不渲染该项(部署侧按实际备案结果注入)。 */
  icpNumber?: string | undefined
  /** 形如 "苏公网安备3202XXXXXXXXXXXX号";链接编码取串内数字段。 */
  policeNumber?: string | undefined
  /** 开源组件声明页地址(门户/管理端各自路由);缺省则不渲染该入口。 */
  licensesHref?: string | undefined
  /** dark 用于深色底(登录页实景图),light 用于浅色内容区。 */
  tone?: 'light' | 'dark'
}

/**
 * 站点合规页脚(2026-11-02 补):ICP 备案 + 公安联网备案 + 开源组件声明入口。
 * 纯展示组件,备案号由调用方从 /api/portal/site-info 取;两项都空且无声明页时不渲染,
 * 避免未备案环境出现空白条。
 */
export function SiteFooter({
  icpNumber,
  policeNumber,
  licensesHref,
  tone = 'light',
}: SiteFooterProps) {
  const icp = icpNumber?.trim() ?? ''
  const police = policeNumber?.trim() ?? ''
  const policeCode = police.match(/\d{8,}/)?.[0]
  if (!icp && !police && !licensesHref) return null

  // 浅色底取 #595959(白底 7:1,过 AA);#8c8c8c 仅 3.36:1,12px 小字不达标(2026-11 评审)
  const color = tone === 'dark' ? 'rgba(255,255,255,0.78)' : '#595959'
  const linkStyle = {
    color,
    fontSize: 12,
    textDecoration: 'none',
    textShadow: tone === 'dark' ? '0 1px 4px rgba(0,0,0,0.5)' : undefined,
  } as const

  return (
    <Flex justify="center" align="center" gap={16} wrap style={{ padding: '12px 0' }}>
      {icp && (
        <a href={ICP_QUERY_URL} target="_blank" rel="noopener noreferrer" style={linkStyle}>
          {icp}
        </a>
      )}
      {police &&
        (policeCode ? (
          <a
            href={`${POLICE_QUERY_URL}${policeCode}`}
            target="_blank"
            rel="noopener noreferrer"
            style={linkStyle}
          >
            {police}
          </a>
        ) : (
          <span style={linkStyle}>{police}</span>
        ))}
      {licensesHref && (
        // 站内跳转走路由 Link,避免裸 <a> 触发整页刷新(约 400KB 重下,2026-11 评审)
        <Link to={licensesHref} style={linkStyle}>
          开源组件声明
        </Link>
      )}
    </Flex>
  )
}
