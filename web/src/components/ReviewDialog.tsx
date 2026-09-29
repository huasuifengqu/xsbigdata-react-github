import { apiErrorMessage } from '@shared/api/http'
import { busyModalClose } from '@shared/utils/dialogClose'
import { Alert, Button, Flex, Input, Modal, Radio, Typography } from 'antd'
import { useState } from 'react'
import type { ReactNode } from 'react'

/**
 * 审核弹窗状态机:
 * 结论 通过/拒绝 二选一,拒绝时原因必填;打开时预选结论(已驳回行默认拒绝)。
 * extra(2026-09-28 A1)为可选附加区块(如"同时授予专家身份"勾选),随"通过"结论显示。
 * 由父组件条件挂载;提交回调失败时弹窗保持打开并展示错误。
 */
export function ReviewDialog({
  title,
  subject,
  rejectLabel = '拒绝',
  initialApprove = true,
  saving = false,
  error,
  extra,
  onSubmit,
  onClose,
}: {
  title: string
  /** 弹窗内只读展示的审核对象(姓名/标题等)。 */
  subject: string
  rejectLabel?: string
  initialApprove?: boolean
  saving?: boolean
  error?: unknown
  /** 附加区块:结论切到"拒绝"时隐藏(如门户账号审核的专家授予勾选)。 */
  extra?: ReactNode
  onSubmit: (approve: boolean, reason: string | undefined) => Promise<void>
  onClose: () => void
}) {
  const [approve, setApprove] = useState(initialApprove)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)

  const submit = async () => {
    if (!approve && !reason.trim()) {
      setReasonError(`${rejectLabel}必须填写原因`)
      return
    }
    setReasonError(null)
    try {
      await onSubmit(approve, reason.trim() || undefined)
    } catch {
      // 失败由父级 mutation 状态经 error prop 呈现,弹窗保持打开;此处仅避免未处理拒绝
    }
  }

  return (
    <Modal
      open
      title={title}
      width={480}
      onCancel={onClose}
      destroyOnHidden
      {...busyModalClose(saving)}
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button key="submit" type="primary" htmlType="submit" form="review-form" loading={saving}>
          提交
        </Button>,
      ]}
    >
      <form
        id="review-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Flex vertical gap={16}>
          <Flex align="center" gap={4}>
            审核对象:<strong>{subject}</strong>
          </Flex>
          <Radio.Group
            value={approve ? 'approve' : 'reject'}
            onChange={(e) => setApprove(e.target.value === 'approve')}
            options={[
              { value: 'approve', label: '通过' },
              { value: 'reject', label: rejectLabel },
            ]}
          />
          {approve && extra}
          <div>
            <Input.TextArea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={200}
              showCount
              status={reasonError ? 'error' : ''}
              placeholder={approve ? '选填' : '必填,将回传给对方'}
            />
            {reasonError && (
              <div role="alert">
                <Typography.Text type="danger">{reasonError}</Typography.Text>
              </div>
            )}
          </div>
          {error != null && <Alert type="error" title={apiErrorMessage(error)} />}
        </Flex>
      </form>
    </Modal>
  )
}
