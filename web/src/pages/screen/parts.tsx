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
  title?: ReactNode
  extra?: ReactNode
  children: ReactNode
  style?: CSSProperties
}) {
  return (
    <div
      className="screen-panel"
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
          className="screen-panel-title"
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

/**
 * ECharts 容器:容器常驻(无 React 子节点——ECharts init 会清空容器,与 React 争节点会抛
 * "removeChild: not a child of this node",工作台同款问题),空态/加载态走 Centered 覆盖层。
 * 容器本身绝对定位铺满外壳:外壳在高度未定值的父级下退化为 0 高,不会按 ECharts 内层像素高度
 * 反向撑开所在栏(否则大屏中栏会被顶出视口,产业图标条溢出)。
 */
export function ChartBox({
  option,
  loadingText,
}: {
  option: EChartsOptionLike | null
  loadingText?: string
}) {
  const { containerRef } = useChart(option)
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: 0 }}>
      <div
        ref={containerRef}
        style={{ position: 'absolute', inset: 0, visibility: option ? 'visible' : 'hidden' }}
      />
      {!option && <Centered>{loadingText ?? '暂无数据'}</Centered>}
    </div>
  )
}
