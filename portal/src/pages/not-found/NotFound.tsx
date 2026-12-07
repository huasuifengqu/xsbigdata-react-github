import { useNavigate } from '@tanstack/react-router'
import { Button, Card, Typography } from 'antd'

/** 404。 */
export function NotFound() {
  const navigate = useNavigate()
  return (
    <Card style={{ textAlign: 'center' }} styles={{ body: { padding: 48 } }}>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        页面不存在
      </Typography.Title>
      <Button onClick={() => void navigate({ to: '/' })}>返回首页</Button>
    </Card>
  )
}
