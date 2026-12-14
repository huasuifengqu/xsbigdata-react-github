/** 打点页签键(粮油专用四态)。 */
export type PointTabKey = 'sensor' | 'camera' | 'control' | 'agri'

/**
 * 打点页签条(R3-4 拆解自 IndustryDetailScreen.tsx,逐字段搬运):
 * 悬浮于中栏底部的胶囊按钮组,主屏 agri 态与地图打点过滤共用。
 */
export function PointTabBar({
  value,
  onChange,
}: {
  value: PointTabKey | undefined
  onChange: (v: PointTabKey) => void
}) {
  const tabs: { key: PointTabKey; label: string }[] = [
    { key: 'sensor', label: '物联设备分布' },
    { key: 'camera', label: '监控设备分布' },
    { key: 'control', label: '灌溉设备分布' },
    { key: 'agri', label: '无人农机' },
  ]
  return (
    <div
      style={{
        position: 'absolute',
        bottom: '4.2vh',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 10,
        display: 'flex',
        justifyContent: 'center',
        gap: 1,
      }}
    >
      {tabs.map((t) => (
        <button
          key={t.key}
          aria-pressed={value === t.key}
          type="button"
          onClick={() => onChange(t.key)}
          style={{
            fontFamily: 'inherit',
            fontSize: 'clamp(13px,1.1vw,21px)',
            lineHeight: 1.75,
            fontWeight: 500,
            borderRadius: 0,
            padding: '4px clamp(6px,1.25vw,24px)',
            whiteSpace: 'nowrap',
            border: '1px solid #2c6e5c',
            backgroundColor: value === t.key ? '#286061' : '#114043',
            color: value === t.key ? '#fff' : '#add3da',
            cursor: 'pointer',
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
