import './detail/IndustryDetail.css'
import { vrLink } from './detail/vrLink'
import { INDUSTRY_META, screenApi, type MapPoint } from '@/api/screen'
import { screenKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { DetailCenterColumn } from './detail/centerColumn'
import { CameraDialog, ValveDialog } from './detail/dialogs'
import { HistoryPanel } from './detail/HistoryPanel'
import { DetailLeftColumn } from './detail/leftColumn'
import { MachineryPanel } from './detail/MachineryPanel'
import { PointTabBar, type PointTabKey } from './detail/PointTabBar'
import { DetailRightColumn, ReadingsTable } from './detail/rightColumn'
import { Panel, Centered } from './parts'
import { ScreenWeatherBar } from './ScreenWeatherBar'

/** 产业码 → 名称(也接受中文名直入)。 */
function resolveIndustry(type: string | undefined): string | null {
  if (!type) return null
  if (type in INDUSTRY_META) return INDUSTRY_META[type] ?? null
  if (Object.values(INDUSTRY_META).includes(type)) return type
  return null
}

/**
 * 产业详情大屏(R3-4 拆解后):主文件只做布局编排——
 * 通用模板(蔬菜/茶果/兜底)+ 种业系(花卉/水产/种业/中药)+ 粮油专用,
 * 差异按产业条件渲染;各栏自取数(detail/ 子组件),chart option 构建在 lib/industryCharts 纯函数。
 */
export function IndustryDetailScreen() {
  // 页面由生产树 /screen/industry/$type 与测试即席树同形挂载,组件不与路由同文件,
  // 用 strict:false 取全路由宽松参数形态(值仍是 $type 段的原始串)
  const { type } = useParams({ strict: false })
  const industry = resolveIndustry(type)
  const navigate = useNavigate()
  const [tab, setTab] = useState<PointTabKey>('sensor')

  useEffect(() => {
    if (!industry) void navigate({ to: '/screen/industry', replace: true })
  }, [industry, navigate])

  if (!industry) return null
  const isLiangyou = industry === '粮油'
  const isZy = ['花卉', '水产', '种业', '中药'].includes(industry)
  const showTabs = isLiangyou

  return (
    <div
      style={{
        position: 'relative',
        height: '100%',
        // border-box:否则竖向 padding 会叠加在 100% 之外,底部面板被顶出视口
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        padding: '10.8vh 0.55vw 1.2vh',
        gap: '0.6vh',
      }}
    >
      {/* 左上角天气条:绝对定位于 padding 区,面板顶端与产业大屏主页(农用地分布)对齐 */}
      <div style={{ position: 'absolute', left: '1vw', top: '1.6vh', zIndex: 10 }}>
        <ScreenWeatherBar />
      </div>
      {showTabs && tab === 'agri' ? (
        <div
          style={{
            position: 'relative',
            flexGrow: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <MachineryPanel />
          <PointTabBar value={tab} onChange={setTab} />
        </div>
      ) : (
        <DetailBody
          key={industry}
          industry={industry}
          isZy={isZy}
          isLiangyou={isLiangyou}
          tab={tab}
          onTab={setTab}
        />
      )}
    </div>
  )
}

/**
 * 详情主体编排:左(种类占比/设备状态/报警月)+ 中(农田地图/打点)+ 右(实时表/曲线/远程控制),
 * 曲线放在相应产业的侧栏，弹窗保留在屏根容器。
 * 传感器选中态跨栏(右栏行点击 → 历史面板),因此收口在这里。
 */
function DetailBody({
  industry,
  isZy,
  isLiangyou,
  tab,
  onTab,
}: {
  industry: string
  isZy: boolean
  isLiangyou: boolean
  tab: PointTabKey | undefined
  onTab: (v: PointTabKey) => void
}) {
  const mapNodes = useQuery({
    queryKey: screenKeys.nodes(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.mapNodes({ industry }, signal),
    refetchInterval: 60000,
  })
  // 老版从蓝莓种植和一号棚开始，节点接口的顺序则按台账编号。
  const nodes = (mapNodes.data ?? [])
    .map((n) => {
      const reported = n.sensors.filter((s) => s.latest != null)
      const sensors = [...(reported.length ? reported : n.sensors)]
      const priority = (name: string) => (/土壤EC|二氧化碳/.test(name) ? 0 : 1)
      sensors.sort((a, b) => priority(a.name) - priority(b.name))
      return { ...n, sensors }
    })
    .sort((a, b) => nodeRank(a.name) - nodeRank(b.name))
  const [nodeName, setNodeName] = useState<string | null>(null)
  const [sensorId, setSensorId] = useState<number | null>(null)
  const node = nodes.find((n) => n.name === nodeName) ?? nodes[0]
  const activeSensor =
    node?.sensors.find((s) => s.id === sensorId) ??
    node?.sensors.find((s) => s.latest != null) ??
    node?.sensors[0]
  const [cameraOpen, setCameraOpen] = useState<MapPoint | null>(null)
  const [valveDlg, setValveDlg] = useState<{ deviceId: number; title: string } | null>(null)

  function openCamera(p: MapPoint) {
    const vr = vrLink(p)
    if (vr) window.open(vr, '_blank', 'noopener,noreferrer')
    else setCameraOpen(p)
  }

  const history =
    !isLiangyou && activeSensor ? (
      <HistoryPanel sensorId={activeSensor.id} name={activeSensor.name} unit={activeSensor.unit} />
    ) : (
      <Panel title="历史数据曲线">
        <Centered>暂无历史数据</Centered>
      </Panel>
    )
  const readings = (
    <ReadingsTable
      nodes={nodes}
      node={node}
      activeId={activeSensor?.id}
      loading={mapNodes.isPending}
      failed={mapNodes.isError}
      onNode={(name) => {
        setNodeName(name)
        setSensorId(null)
      }}
      onSelect={setSensorId}
    />
  )
  return (
    <div
      className="industry-detail"
      style={{ display: 'flex', flexGrow: 1, minHeight: 0, gap: '0.6vw' }}
    >
      {/* 左栏 */}
      <DetailLeftColumn industry={industry} isZy={isZy} isLiangyou={isLiangyou}>
        {!isZy && !isLiangyou && (
          <>
            {history}
            {readings}
          </>
        )}
      </DetailLeftColumn>

      {/* 中栏:农田地图 */}
      <DetailCenterColumn
        industry={industry}
        isLiangyou={isLiangyou}
        tab={tab}
        onTab={onTab}
        onCamera={openCamera}
        onValve={(p) => setValveDlg({ deviceId: p.deviceId!, title: `${p.name}阀门控制` })}
      />

      {/* 右栏 */}
      <DetailRightColumn
        industry={industry}
        isZy={isZy}
        isLiangyou={isLiangyou}
        onCamera={openCamera}
      >
        {isZy && (
          <>
            {readings}
            {history}
          </>
        )}
      </DetailRightColumn>

      {cameraOpen && <CameraDialog point={cameraOpen} onClose={() => setCameraOpen(null)} />}
      {valveDlg && (
        <ValveDialog
          deviceId={valveDlg.deviceId}
          title={valveDlg.title}
          onClose={() => setValveDlg(null)}
        />
      )}
    </div>
  )
}

function nodeRank(name: string) {
  if (name.includes('蓝莓种植')) return 0
  const number = name.match(/(\d+)号(?:棚|位置)/)?.[1]
  return number ? Number(number) : 1000
}
