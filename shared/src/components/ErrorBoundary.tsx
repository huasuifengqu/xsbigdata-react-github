import { Alert, Button } from 'antd'
import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/** 全局错误边界:渲染期异常兜底(路由懒加载错误另有 RouteError)。 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // 安全审查 L-19:生产环境静音——异常细节与组件栈不再刷控制台,后续可在此接入聚合上报;
    // 开发期保留输出便于定位(shared 经 web/portal 的 vite 构建,import.meta.env 由 vite/client 提供)
    if (import.meta.env.DEV) {
      console.error('[ErrorBoundary]', error, info.componentStack)
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: 16,
          }}
        >
          {/* 生产固定中性文案,不透异常细节(信息泄露面收敛);DEV 保留 detail 便于定位 */}
          <Alert
            type="error"
            title={
              import.meta.env.DEV
                ? `页面发生异常:${this.state.error.message || '未知错误'}`
                : '页面出现异常,请刷新重试'
            }
          />
          <Button onClick={() => window.location.reload()}>刷新页面</Button>
        </div>
      )
    }
    return this.props.children
  }
}
