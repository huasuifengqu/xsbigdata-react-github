import { App as AntdApp } from 'antd'
import { useEffect } from 'react'
import { bindMessageApi } from './toast'

/** MessageBridge:把 <AntdApp> 的 message 实例绑定进 toast 桥(见 ./toast,双端主题根共用)。 */
export function MessageBridge() {
  const { message } = AntdApp.useApp()
  useEffect(() => {
    bindMessageApi(message)
    return () => bindMessageApi(null)
  }, [message])
  return null
}
