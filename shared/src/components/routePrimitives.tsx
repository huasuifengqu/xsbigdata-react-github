import { Spin } from 'antd'
import { Suspense, type ReactNode } from 'react'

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
 * RouteError 收编后双端 chunk 失败自愈文案单点维护。
 * error 经 props 注入——TanStack Router 的 errorComponent 形态(1.170.41 无
 * useRouteError hook,nkyoa 同款适配);error 可选是门户切换前的窗口期口径:
 * 门户侧仍以无 props 的 errorElement 形态引用本组件,渲染期出错时落兜底文案,
 * 门户路由批次(1c)切换后两端同形。 */
export function RouteError({ error }: { error?: unknown }) {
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
      ) : import.meta.env.DEV ? (
        // 非 chunk 错误生产固定中性文案,不透 error.message(可能含堆栈/URL 细节);
        // DEV 保留 detail 便于定位
        <>页面加载失败:{message}</>
      ) : (
        <>页面加载失败,请刷新重试</>
      )}
    </div>
  )
}
