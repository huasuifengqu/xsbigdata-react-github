import { Spin } from 'antd'
import { Suspense, type ReactNode } from 'react'
import { useRouteError } from 'react-router'

/** 探测/懒加载期间的整屏等待(双端共用,R5-2 收编)。 */
export function Splash() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Spin size="large" />
    </div>
  )
}

/** 懒加载页面统一 Suspense(React.lazy 渲染必须落在某个 Suspense 边界内)。 */
export function LazySuspense({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Splash />}>{children}</Suspense>
}

/** 路由级错误兜底(懒加载 chunk 失败给"刷新页面"出路,兼容版本更新场景)。
 * RouteError 收编后双端 chunk 失败自愈文案单点维护。 */
export function RouteError() {
  const error = useRouteError()
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '页面加载失败'
  const isChunkError = /Failed to fetch|Importing a module script failed|Loading chunk/i.test(
    message,
  )
  return (
    <div
      style={{
        minHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
      }}
    >
      {isChunkError ? (
        <>
          <Spin size="large" />
          <span>系统已更新,正在刷新页面…</span>
        </>
      ) : (
        <>页面加载失败:{message}</>
      )}
    </div>
  )
}
