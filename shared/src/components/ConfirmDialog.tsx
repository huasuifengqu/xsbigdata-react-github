import { Alert, Flex, Modal } from 'antd'
import type { ButtonProps } from 'antd'

import { busyModalClose } from '../utils/dialogClose'

/** 对外颜色语义(沿用调用方枚举,保持 props 接口不变)。 */
type ConfirmColor = 'error' | 'primary' | 'warning' | 'info' | 'success'

/**
 * confirmColor → antd 确认按钮配色(v6 的 color + variant 组合,不混用 legacy type):
 * error=红色实心(删除类默认),primary=主题绿实心,其余语义色映射到最接近的预设色。
 */
const OK_BUTTON_PROPS: Record<ConfirmColor, ButtonProps> = {
  error: { color: 'danger', variant: 'solid' },
  primary: { color: 'primary', variant: 'solid' },
  success: { color: 'green', variant: 'solid' },
  warning: { color: 'gold', variant: 'solid' },
  info: { color: 'geekblue', variant: 'solid' },
}

/**
 * 通用确认弹窗:警示条 + 取消/确认。删除类操作默认红色按钮;
 * 提交在途(busy)时禁止遮罩/Esc/右上角关闭;取消按钮不禁用
 * (busy 只锁确认与误关,不锁主动取消)。
 * error 槽位承接提交失败的反馈文案(如 mutation 错误):非空时在警示条下方
 * 追加错误 Alert,弹窗保持打开供用户重试/取消;为空(null/undefined)不渲染。
 * 原 web 本地组件收编双端单点(R6 复审):web 与 portal 共用同一形态,
 * 消除"管理端有确认守卫、门户裸奔"的双端漂移。
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmText = '删除',
  confirmColor = 'error',
  busy = false,
  error = null,
  onClose,
  onConfirm,
}: {
  open: boolean
  title: string
  message: string
  confirmText?: string
  confirmColor?: ConfirmColor
  busy?: boolean
  error?: string | null
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Modal
      open={open}
      title={title}
      width={380}
      onCancel={onClose}
      onOk={onConfirm}
      okText={confirmText}
      cancelText="取消"
      okButtonProps={{ disabled: busy, ...OK_BUTTON_PROPS[confirmColor] }}
      destroyOnHidden
      {...busyModalClose(busy)}
    >
      <Flex vertical gap={8}>
        <Alert type="warning" showIcon title={message} style={{ whiteSpace: 'pre-line' }} />
        {error && <Alert type="error" showIcon title={error} />}
      </Flex>
    </Modal>
  )
}
