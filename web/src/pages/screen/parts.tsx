import type { ReactNode } from 'react'
import type { CSSProperties } from 'react'
import type { EChartsOptionLike } from '../../lib/echartsTypes'
import { useChart } from '../../hooks/useChart'

/**
 * 大屏共享面板件族(产业屏/详情屏/用电屏/设备屏统一外观):
 * 深色面板 + 中央胶囊标题 + 内容区;ChartBox 封装 ECharts 容器(空态/加载态内聚)。
 */
export function Panel({
  title,
  extra,
  children,
  style,
}: {
  title?: string
  extra?: ReactNode
  children: ReactNode
  style?: CSSProperties
}) {
  return (
    <div
      style={{
        backgroundColor: 'rgba(8,35,29,0.92)',
        border: '1px solid rgba(44,110,92,0.55)',
        borderRadius: 12,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        flexGrow: 1,
        position: 'relative',
        paddingTop: 6,
        ...style,
      }}
    >
      {title && (
        <div
          style={{
            alignSelf: 'center',
            width: '74%',
            textAlign: 'center',
            backgroundColor: 'rgba(24,122,94,0.85)',
            color: '#eafff6',
            fontSize: 13,
            fontWeight: 600,
            paddingBlock: 3,
            borderRadius: '0 0 8px 8px',
            flexShrink: 0,
            zIndex: 1,
          }}
        >
          {title}
        </div>
      )}
      <div style={{ position: 'relative', flexGrow: 1, minHeight: 0 }}>
        {children}
        {extra && <div style={{ position: 'absolute', top: 4, right: 8, zIndex: 3 }}>{extra}</div>}
      </div>
    </div>
  )
}

export function Centered({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#8fd8c6',
        fontSize: 13,
      }}
    >
      {children}
    </div>
  )
}

export function ChartBox({
  option,
  loadingText,
}: {
  option: EChartsOptionLike | null
  loadingText?: string
}) {
  const { containerRef } = useChart(option)
  if (!option) return <Centered>{loadingText ?? '暂无数据'}</Centered>
  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
}
