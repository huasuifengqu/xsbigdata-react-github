import { Card, Typography, theme } from 'antd'
import type { CSSProperties, ReactNode } from 'react'

/**
 * 后台卡片统一外壳:标题(主色加粗,走 antd Card 头部)+ 右侧操作位 + 内容区。
 * 工作台原先五处卡片标题各写各的(有的在 body 里、有的用主色、有的纯加粗),
 * 收敛到这一处后标题层级与操作位位置一致。
 */
export function SectionCard({
  title,
  extra,
  children,
  style,
  bodyStyle,
}: {
  title: ReactNode
  extra?: ReactNode
  children: ReactNode
  /** 卡片外框样式(高度/伸缩由调用方定)。 */
  style?: CSSProperties
  /** 内容区样式(默认 12px 内边距)。 */
  bodyStyle?: CSSProperties
}) {
  const { token } = theme.useToken()
  return (
    <Card
      size="small"
      title={
        <Typography.Text strong style={{ color: token.colorPrimary }}>
          {title}
        </Typography.Text>
      }
      {...(extra ? { extra } : {})}
      {...(style ? { style } : {})}
      styles={{ body: { padding: 12, ...bodyStyle } }}
    >
      {children}
    </Card>
  )
}
