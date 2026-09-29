import { screenApi, type MapPoint } from '@/api/screen'
import { screenKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'

import { Panel } from '../parts'
import { FarmlandMap } from './farmlandMap'
import { PointTabBar, type PointTabKey } from './PointTabBar'

/**
 * 详情中栏(R3-4 拆解自 IndustryDetailScreen.tsx):农田地图(自取打点数据)+
 * 粮油打点页签悬浮层;弹窗开合经回调上抛,保持弹窗挂载层级不变。
 */
export function DetailCenterColumn({
  industry,
  isLiangyou,
  fitRatio,
  tab,
  onTab,
  onCamera,
  onValve,
}: {
  industry: string
  isLiangyou: boolean
  fitRatio: number
  tab: PointTabKey | undefined
  onTab: (v: PointTabKey) => void
  onCamera: (p: MapPoint) => void
  onValve: (p: MapPoint) => void
}) {
  const mapPoints = useQuery({
    queryKey: screenKeys.points(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.mapPoints(industry, signal),
  })
  const mapNodes = useQuery({
    queryKey: screenKeys.nodes(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.mapNodes({ industry }, signal),
  })

  return (
    <Panel style={{ flexGrow: 1, minWidth: 0 }}>
      <FarmlandMap
        industry={industry}
        fitRatio={fitRatio}
        tab={isLiangyou ? tab : undefined}
        points={mapPoints.data ?? []}
        nodes={mapNodes.data ?? []}
        onCamera={onCamera}
        onValve={onValve}
      />
      {isLiangyou && <PointTabBar value={tab} onChange={onTab} />}
    </Panel>
  )
}
