import { Alert, Button } from 'antd'

export function QueryFailure({
  title,
  retry,
  retrying,
}: {
  title: string
  retry: () => void
  retrying: boolean
}) {
  return (
    <Alert
      type="error"
      title={title}
      action={
        <Button size="small" loading={retrying} aria-label={`重试：${title}`} onClick={retry}>
          重试
        </Button>
      }
    />
  )
}
