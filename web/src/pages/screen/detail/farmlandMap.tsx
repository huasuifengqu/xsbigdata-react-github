import { screenApi, type MapPoint, type MonitorNodeLike } from '@/api/screen'
import { adminApi } from '@/api/admin'
import { FarmSurface } from './FarmSurface'
import { geoJsonToBlockLines, probeFarmlandImageSize } from '@/lib/farmland'
import { screenKeys, settingKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Centered } from '../parts'
import { TEXT_BTN_STYLE } from './styles'

export function FarmlandMap({
  industry,
  tab,
  points,
  nodes,
  onCamera,
  onValve,
}: {
  industry: string
  tab?: 'sensor' | 'camera' | 'control' | 'agri' | undefined
  points: MapPoint[]
  nodes: MonitorNodeLike[]
  onCamera: (p: MapPoint) => void
  onValve: (p: MapPoint) => void
}) {
  const cfg = useQuery({
    queryKey: screenKeys.farmlandConfig(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.farmlandConfig(industry, signal),
  })
  const blocksUrl = cfg.data?.blocks
  const blocks = useQuery({
    queryKey: screenKeys.farmlandBlocks(industry, blocksUrl),
    enabled: !!blocksUrl,
    queryFn: async ({ signal }) => {
      if (!blocksUrl) return []
      const url = new URL(blocksUrl, window.location.origin)
      const response = await fetch(url, {
        signal,
        credentials: 'same-origin',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) throw new Error('田块边界加载失败')
      return geoJsonToBlockLines(await response.json())
    },
    retry: false,
  })
  const settings = useQuery({
    queryKey: settingKeys.map(),
    queryFn: ({ signal }) => adminApi.settings.map.get(signal),
    enabled: Boolean(cfg.data?.image),
    retry: false,
  })
  const [baiduFailed, setBaiduFailed] = useState(false)
  const ak = settings.data?.provider === 'baidu' ? settings.data.keyBaidu : null
  const image = cfg.data?.image
  const size = useQuery({
    queryKey: ['screen', 'farm-image-size', image],
    enabled: !!image,
    queryFn: async () => {
      const result = image && (await probeFarmlandImageSize(image))
      if (!result) throw new Error('底图加载失败')
      return result
    },
    retry: 1,
  })
  const [card, setCard] = useState<{ x: number; y: number; node: MonitorNodeLike } | null>(null)

  if (card && tab && tab !== 'sensor') setCard(null)
  if (cfg.isError || size.isError) return <Centered>农田地图加载失败，请刷新页面</Centered>
  if (cfg.isSuccess && (!image || !cfg.data?.bounds))
    return <Centered>该产业暂未配置农田底图(可到 贴图标定 页配置)</Centered>
  if (!image || !cfg.data?.bounds || !size.data || settings.isPending)
    return <Centered>园区底图加载中…</Centered>
  const bounds = cfg.data.bounds
  if (bounds[0] >= bounds[2] || bounds[1] >= bounds[3] || bounds[3] >= 90 || bounds[1] <= -90)
    return <Centered>园区坐标无效，请检查贴图标定</Centered>
  return (
    <>
      <FarmSurface
        key={ak && !baiduFailed ? 'baidu' : 'local'}
        ak={baiduFailed ? null : (ak ?? null)}
        image={image}
        bounds={bounds}
        size={size.data}
        industry={industry}
        blocks={blocks.data ?? []}
        tab={tab}
        nodes={nodes}
        points={points}
        onCamera={onCamera}
        onValve={onValve}
        onFailed={setBaiduFailed}
        onNode={(node, x, y) => setCard({ node, x, y })}
      />
      {baiduFailed && (
        <span
          role="status"
          style={{ position: 'absolute', top: 8, left: 10, color: '#ffdf73', fontSize: 12 }}
        >
          百度地图加载失败，已切回内置地图
        </span>
      )}
      {blocksUrl && blocks.isError && (
        <span style={{ position: 'absolute', bottom: 8, left: 8, color: '#ffdf73' }}>
          田块边界加载失败
        </span>
      )}
      {card && (!tab || tab === 'sensor') && (
        <NodeInfoCard card={card} onClose={() => setCard(null)} />
      )}
    </>
  )
}

function NodeInfoCard({
  card,
  onClose,
}: {
  card: { x: number; y: number; node: MonitorNodeLike }
  onClose: () => void
}) {
  const node = card.node
  return (
    <div
      style={{
        position: 'absolute',
        left: `clamp(0px, ${card.x}px, max(0px, 100% - 250px))`,
        top: `clamp(0px, ${card.y}px, max(0px, 100% - 250px))`,
        maxHeight: 220,
        overflowY: 'auto',
        width: 230,
        padding: 8,
        zIndex: 10,
        backgroundColor: 'rgba(8,35,29,0.95)',
        border: '1px solid #2c6e5c',
        borderRadius: 4,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 12, color: '#45e0b0' }}>{node.name}</div>
        <button type="button" style={TEXT_BTN_STYLE} onClick={onClose}>
          ×
        </button>
      </div>
      <div style={{ fontSize: 11, color: '#8fd8c6' }}>
        {node.plotName ?? ''} · {node.sensors.length} 台传感器
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 4 }}>
        {node.sensors.map((s) => (
          <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 11, color: '#bdeee0' }}>{s.name}</div>
            <div
              style={{
                fontSize: 11,
                color:
                  s.online === 'Offline' ? '#a9bcc8' : s.online === 'Alarm' ? '#ff977e' : '#ffd76e',
              }}
            >
              {s.latest ?? '—'} {s.unit ?? ''}{' '}
              {s.online === 'Offline' ? '(离线)' : s.online === 'Alarm' ? '(报警)' : ''}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
