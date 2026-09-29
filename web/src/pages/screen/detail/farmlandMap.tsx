import { screenApi, type MapPoint, type MonitorNodeLike } from '@/api/screen'

import {
  farmlandOverlayRect,
  fitFarmlandViewOption,
  pointIconOffsets,
  probeFarmlandImageSize,
  type FarmlandImgSize,
} from '@/lib/farmland'
import {
  cameraScatterSeries,
  controlScatterSeries,
  farmlandGeoOption,
  nodeScatterSeries,
} from '@/lib/industryCharts'
import { registerXishanMap } from '@/lib/xishanMap'
import { screenKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'

import { useChart } from '../../../hooks/useChart'
import { Centered } from '../parts'
import { TEXT_BTN_STYLE } from './styles'

/**
 * 农田地图(贴图 + 打点 + 信息卡;R3-4 拆解自 IndustryDetailScreen.tsx):
 * geo 基座/打点 series 的 option 构建收敛在 lib/industryCharts 纯函数,
 * 本组件只做取数、视野标定与 setOption 编排(零行为变化)。
 */
export function FarmlandMap({
  industry,
  fitRatio,
  tab,
  points,
  nodes,
  onCamera,
  onValve,
}: {
  industry: string
  fitRatio: number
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
  const [imgSize, setImgSize] = useState<FarmlandImgSize | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [card, setCard] = useState<{ x: number; y: number; node: MonitorNodeLike } | null>(null)

  useEffect(() => {
    let alive = true
    registerXishanMap()
      .then(() => alive && setMapReady(true))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    const image = cfg.data?.image
    if (!image) return
    void probeFarmlandImageSize(image).then(setImgSize)
  }, [cfg.data?.image])

  const option = useMemo(() => {
    if (!mapReady) return null
    return farmlandGeoOption()
  }, [mapReady])

  const { containerRef, chartRef } = useChart(option)

  // 视野标定 + 贴图 + 打点(数据或尺寸变化后重算)
  useEffect(() => {
    const chart = chartRef.current
    const bounds = cfg.data?.bounds
    if (!chart || !bounds || bounds.length !== 4) return
    const fit = fitFarmlandViewOption(chart, bounds, chart.getWidth(), fitRatio, imgSize)
    if (!fit) return
    chart.setOption({ geo: { zoom: fit.zoom, center: fit.center } })
    const image = cfg.data?.image
    if (image) {
      const sw = chart.convertToPixel({ geoIndex: 0 }, [bounds[0], bounds[1]])
      const ne = chart.convertToPixel({ geoIndex: 0 }, [bounds[2], bounds[3]])
      const rect = farmlandOverlayRect(sw as [number, number], ne as [number, number], imgSize)
      if (rect) {
        chart.setOption({
          graphic: [
            {
              id: 'farmland-image',
              type: 'image',
              left: rect.left,
              top: rect.top,
              z: 1,
              silent: true,
              style: { image, width: rect.width, height: rect.height },
            },
          ],
        })
      }
    }
    // 打点:tab 过滤(粮油)或节点/摄像机双 series(通用)
    const cameras = points.filter((p) => p.category === 'camera')
    const controls = points.filter((p) => p.category === 'control')
    const series: Record<string, unknown>[] = []
    if (tab === undefined || tab === 'sensor') {
      const { nodeOffsets } = pointIconOffsets(nodes, cameras, 55, -48.5)
      series.push(nodeScatterSeries(nodes, nodeOffsets))
    }
    if (tab === undefined || tab === 'camera') {
      const { cameraOffsets } = pointIconOffsets(nodes, cameras, 55, -48.5)
      series.push(cameraScatterSeries(cameras, cameraOffsets))
    }
    if (tab === 'control') {
      series.push(controlScatterSeries(controls))
    }
    chart.setOption({ series }, { replaceMerge: ['series'] })
  }, [cfg.data, chartRef, fitRatio, imgSize, industry, mapReady, nodes, points, tab])

  // 点击:摄像机 → 播放;控制 → 阀门弹窗;节点 → 信息卡;空白 → 关卡
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const onClick = (evt: unknown) => {
      const params = evt as {
        seriesId?: string
        name?: string
        event?: { offsetX?: number; offsetY?: number }
        data?: { raw?: unknown }
      }
      if (params.seriesId === 'cameras') {
        const raw = params.data?.raw as MapPoint | undefined
        if (raw) onCamera(raw)
      } else if (params.seriesId === 'controls') {
        const raw = params.data?.raw as MapPoint | undefined
        if (raw?.deviceId) onValve(raw)
      } else if (params.seriesId === 'nodes') {
        const raw = params.data?.raw as MonitorNodeLike | undefined
        if (raw && params.event) {
          setCard({
            x: (params.event.offsetX ?? 0) + 12,
            y: (params.event.offsetY ?? 0) + 12,
            node: raw,
          })
        }
      }
    }
    chart.on('click', onClick)
    return () => {
      chart.off('click', onClick)
    }
    // zr 空白点击经 on('click') target 判定简化处理
  }, [chartRef, mapReady, onCamera, onValve])

  const image = cfg.data?.image
  if (!image && cfg.isSuccess) {
    return <Centered>该产业暂未配置农田底图(可到 贴图标定 页配置)</Centered>
  }
  return (
    <>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      {card && <NodeInfoCard card={card} onClose={() => setCard(null)} />}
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
        left: card.x,
        top: card.y,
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
            <div style={{ fontSize: 11, color: s.online ? '#ffd76e' : '#5d7092' }}>
              {s.latest ?? '—'} {s.unit ?? ''} {s.online ? '' : '(离线)'}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
