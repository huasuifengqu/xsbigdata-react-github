import { MessageBridge } from '@shared/components/MessageBridge'
import { App as AntdApp, ConfigProvider, theme } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { useMemo, type ReactNode } from 'react'
import { useThemeStore } from '../stores/theme'

/**
 * 配色基准:农业绿(只覆盖品牌主色,组件形态走 antd 算法):
 * - 亮色主色 #2e7d32(白字对比达标),页面底 #f4f7f3 极浅灰绿;
 * - 暗色主色提亮 #81c784,页面底 #141a16 深灰绿;
 * - 明暗切换走 theme.darkAlgorithm/defaultAlgorithm,与 public/theme-init.js 和
 *   theme store 的 data-theme 属性(键 xs-theme)联动;CSS-in-JS 注入前的样式空窗
 *   由 styles/global.css 按 data-theme 预置 body 底色兜底;
 * - 内层 <AntdApp> 为 message/notification/modal 上下文根:静态方法不消费 React
 *   context(React 19 并发下无法感知主题切换),toast 经
 *   MessageBridge 桥接 App.useApp().message;
 * - dayjs.locale('zh-cn') 在 main.tsx 全局设置(DatePicker 中文化必要条件)。
 */

export function XsTheme({ children }: { children: ReactNode }) {
  const mode = useThemeStore((s) => s.mode)
  const themeConfig = useMemo(
    () => ({
      algorithm: mode === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm,
      token:
        mode === 'dark'
          ? { colorPrimary: '#81c784', colorInfo: '#81c784', colorBgLayout: '#141a16' }
          : { colorPrimary: '#2e7d32', colorInfo: '#2e7d32', colorBgLayout: '#f4f7f3' },
    }),
    [mode],
  )
  return (
    <ConfigProvider locale={zhCN} theme={themeConfig}>
      <AntdApp>
        <MessageBridge />
        {children}
      </AntdApp>
    </ConfigProvider>
  )
}
