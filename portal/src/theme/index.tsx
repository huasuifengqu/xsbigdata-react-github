import { MessageBridge } from '@shared/components/MessageBridge'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { type ReactNode } from 'react'

/**
 * 门户主题:公网门户型站点,固定亮色(不做明暗切换,与管理端不同),
 * 品牌色农业绿对齐管理端(经 ConfigProvider token 下发),组件形态走 antd 默认。
 * 内层 <AntdApp> + MessageBridge 同管理端口径:toast 走 App.useApp().message,
 * 静态方法不消费 React context,禁止使用。
 */

export function PortalTheme({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider
      locale={zhCN}
      theme={{ token: { colorPrimary: '#2e7d32', colorInfo: '#2e7d32' } }}
    >
      <AntdApp>
        <MessageBridge />
        {children}
      </AntdApp>
    </ConfigProvider>
  )
}
