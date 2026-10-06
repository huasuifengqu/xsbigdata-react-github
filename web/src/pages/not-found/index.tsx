import { Link } from '@tanstack/react-router'
import { Button, Flex, Typography } from 'antd'

/** 404 兜底页。 */
export function NotFoundPage() {
  return (
    <Flex vertical align="center" justify="center" gap={16} style={{ minHeight: '50vh' }}>
      <Typography.Title level={1} disabled style={{ fontSize: 72, margin: 0 }}>
        404
      </Typography.Title>
      <Typography.Title level={4} style={{ margin: 0 }}>
        页面不存在或无访问权限
      </Typography.Title>
      <Link to="/">
        <Button variant="outlined">返回首页</Button>
      </Link>
    </Flex>
  )
}
