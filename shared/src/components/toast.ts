import type { MessageInstance } from 'antd/es/message/interface'

/**
 * 全局提示桥(双端共用,R5-2 收编):对外 toast.success/error/warning/info() 调用契约稳定,
 * 内部转发 <AntdApp> 的 App.useApp().message 实例(shared/components/MessageBridge 在挂载时
 * 绑定、卸载时解绑)。antd 静态 message.* 不消费 React context(React 19 并发下无法感知
 * 主题切换),禁止使用。实例未就绪时调用静默丢弃(仅理论竞态:所有页面都挂在布局之下,
 * 实际先于任何交互完成绑定)。
 */
let messageApi: MessageInstance | null = null

export function bindMessageApi(api: MessageInstance | null): void {
  messageApi = api
}

export const toast = {
  success: (text: string) => void messageApi?.success(text),
  error: (text: string) => void messageApi?.error(text),
  warning: (text: string) => void messageApi?.warning(text),
  info: (text: string) => void messageApi?.info(text),
}
