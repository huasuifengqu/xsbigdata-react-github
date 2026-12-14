import { LocalDeviceScreen } from './LocalDeviceScreen'
import { screenApi, type CollectArea } from '@/api/screen'

import { useTMap } from '@/hooks/useTMap'

import { bd09ToGcj02, loadTMap } from '@/lib/tmap'

import { screenKeys } from '@shared/api/queries'

import { formatDateTime } from '@shared/utils/format'

import { useQuery, useQueryClient } from '@tanstack/react-query'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'

import { ChartBox, Centered, Panel } from './parts'

import { ScreenWeatherBar } from './ScreenWeatherBar'

/** 深色错误提示条(农联网接口不可用等错误文案,半透明警示色底)。 */
const ALERT_ERROR_STYLE: CSSProperties = {
  padding: '6px 16px',
  borderRadius: 4,
  fontSize: 13,
  backgroundColor: 'rgba(232,104,74,0.15)',
  color: '#e8684a',
}

/** 表头单元格内联样式:sticky 置顶白底表头,#e0e0e0 分隔线。 */
const TH_STYLE: CSSProperties = {
  padding: '6px 16px',
  borderBottom: '1px solid #e0e0e0',
  fontSize: 11,
  lineHeight: '24px',
  fontWeight: 500,
  textAlign: 'left',
  color: '#8fd8c6',
  position: 'sticky',
  top: 0,
  zIndex: 2,
  backgroundColor: '#fff',
}
const TD_STYLE: CSSProperties = {
  padding: '6px 16px',
  borderBottom: '1px solid #e0e0e0',
  fontSize: 11,
  lineHeight: '20px',
}

interface CollectPoint {
  label: string
  title: string
  name: string
  deviceId: string
  lng: number
  lat: number
}

/** 设备信息大屏:农联网采集点腾讯地图 + 设备状态/历史曲线/报警统计 + 实时数据表。 */
export function DeviceInfoScreen() {
  const [external, setExternal] = useState(false)
  return (
    <div style={{ position: 'relative', height: '100%' }}>
      <button
        type="button"
        style={{
          position: 'absolute',
          zIndex: 15,
          top: '2vh',
          left: '25vw',
          border: '1px solid #318b71',
          background: '#0b4037',
          borderRadius: 6,
          color: '#d3fff4',
          cursor: 'pointer',
          padding: '6px 12px',
        }}
        onClick={() => setExternal(!external)}
      >
        {external ? '切换至本地设备' : '切换至农联网'}
      </button>
      {external ? <ExternalDevices /> : <LocalDeviceScreen />}
    </div>
  )
}

function ExternalDevices() {
  const collect = useQuery({
    queryKey: screenKeys.collectPoints(),
    queryFn: ({ signal }) => screenApi.deviceInfo.collectPoints(signal),
  })
  const points: CollectPoint[] = useMemo(
    () =>
      (collect.data ?? []).flatMap((area: CollectArea) =>
        area.data.map((p) => ({
          label: `${area.title}·${p.name}`,
          title: area.title,
          name: p.name,
          deviceId: p.deviceId,
          lng: p.lon,
          lat: p.lat,
        })),
      ),
    [collect.data],
  )
  // 中心 = 全部采集点算术平均(zoom 14)
  const center = useMemo<[number, number]>(() => {
    if (points.length === 0) return [120.476294, 31.636173]
    const lng = points.reduce((s, p) => s + p.lng, 0) / points.length
    const lat = points.reduce((s, p) => s + p.lat, 0) / points.length
    return [lng, lat]
  }, [points])

  // 渲染期推导默认选中第一个采集点(地图失败也不连累右栏)
  const [picked, setSelected] = useState<CollectPoint | null>(null)
  const selected = picked ?? points[0] ?? null

  return (
    <div
      style={{
        position: 'relative',
        height: '100%',
        // border-box:否则竖向 padding 会叠加在 100% 之外,底部面板被顶出视口
        boxSizing: 'border-box',
        padding: '8.9vh 0.8vw 1.6vh',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6vh',
      }}
    >
      {/* 左上角天气条:与产业大屏/子页一致(面板顶端对齐 8.9vh) */}
      <div style={{ position: 'absolute', left: '1vw', top: '1.6vh', zIndex: 10 }}>
        <ScreenWeatherBar />
      </div>
      <div style={{ display: 'flex', flexGrow: 1, minHeight: 0, gap: '0.6vw' }}>
        {/* 左栏:设备状态双环 + 历史曲线 + 报警统计 */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            width: '23.5%',
            flexShrink: 0,
            minHeight: 0,
          }}
        >
          <Panel title="设备状态统计">
            {selected ? (
              <DeviceStatusDonuts deviceId={selected.deviceId} />
            ) : (
              <Centered>请点击地图采集点</Centered>
            )}
          </Panel>
          {selected && <HistoryChartPanel deviceId={selected.deviceId} />}
          {selected && <WarningsBarPanel deviceId={selected.deviceId} />}
        </div>

        {/* 中栏:腾讯地图 */}
        <Panel style={{ flexGrow: 1, minWidth: 0 }}>
          <DeviceInfoMap
            points={points}
            center={center}
            selected={selected}
            onSelect={setSelected}
          />
        </Panel>

        {/* 右栏:实时数据表 */}
        <Panel title="实时数据">
          {selected ? (
            <RealtimePanel deviceId={selected.deviceId} onSelectName={(name) => void name} />
          ) : (
            <Centered>请点击地图上的采集点</Centered>
          )}
        </Panel>
      </div>
    </div>
  )
}

function DeviceInfoMap({
  points,
  center,
  selected,
  onSelect,
}: {
  points: CollectPoint[]
  center: [number, number]
  selected: CollectPoint | null
  onSelect: (p: CollectPoint) => void
}) {
  const { containerRef, mapRef, error, ready } = useTMap(center, 14)
  const queryClient = useQueryClient()

  // 选中点换高亮图标:通过重建覆盖物实现(最简语义;GLJS 原生 updateGeometries 需保存实例)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || points.length === 0) return
    let disposed = false
    const overlays: { destroy?: () => void }[] = []
    void (async () => {
      const TMap = await loadTMap()
      if (disposed) return
      const geometries = points.map((p) => {
        // 台账坐标为 BD-09,转 GCJ-02 后交腾讯解释
        const wgsLike: [number, number] = [p.lng, p.lat]
        const [lng, lat] = convert(wgsLike)
        return {
          id: String(p.deviceId),
          styleId: selected?.deviceId === p.deviceId ? 'pinActive' : 'pin',
          position: new TMap.LatLng(lat, lng),
          properties: { label: p.label, deviceId: p.deviceId },
          content: p.label,
        }
      })
      const marker = new TMap.MultiMarker({
        map,
        styles: {
          pin: new TMap.MarkerStyle({
            width: 30,
            height: 41,
            anchor: { x: 15, y: 41 },
            src: '/img/pin-collector.webp',
          }),
          pinActive: new TMap.MarkerStyle({
            width: 40,
            height: 55,
            anchor: { x: 20, y: 55 },
            src: '/img/pin-collector.webp',
          }),
        },
        geometries,
      })
      marker.on('click', (evt: unknown) => {
        const geometry = (evt as { geometry?: { properties?: { deviceId?: string } } }).geometry
        const deviceId = geometry?.properties?.deviceId
        const point = points.find((p) => p.deviceId === deviceId)
        if (point) {
          onSelect(point)
          void queryClient.invalidateQueries({ queryKey: screenKeys.deviceInfo.all })
        }
      })
      const label = new TMap.MultiLabel({
        map,
        styles: {
          name: new TMap.LabelStyle({
            color: '#ffffff',
            size: 12,
            offsetY: 10,
            verticalAlignment: 'top',
          }),
        },
        geometries: geometries.map((g) => ({ ...g, styleId: 'name' })),
      })
      overlays.push(marker, label)
    })()
    return () => {
      disposed = true
      overlays.forEach((o) => o.destroy?.())
    }
  }, [ready, mapRef, points, selected, onSelect, queryClient])

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      {error && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#e8684a',
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}
    </div>
  )
}

// BD-09 → GCJ-02(经 lib/tmap 统一转换口径)
function convert(bd: [number, number]): [number, number] {
  return bd09ToGcj02(bd[0], bd[1])
}

function DeviceStatusDonuts({ deviceId }: { deviceId: string }) {
  const status = useQuery({
    queryKey: screenKeys.deviceInfo.status(deviceId),
    queryFn: ({ signal }) => screenApi.deviceInfo.status(deviceId, signal),
  })
  const data = status.data
  const option = useMemo(() => {
    if (!data) return null
    const total = data.sensing.online + data.sensing.offline + data.ctrl.online + data.ctrl.offline
    if (total === 0) return null
    const donut = (online: number, offline: number, cx: string) => ({
      type: 'pie',
      radius: ['28%', '50%'],
      center: [cx, '70%'],
      data: [
        { name: '在线', value: online, itemStyle: { color: '#e37fd4' } },
        { name: '离线', value: offline, itemStyle: { color: '#8fd8c6' } },
      ],
      label: { show: false },
    })
    return {
      title: [
        {
          text: `传感设备 在线数: ${data.sensing.online}`,
          left: '27%',
          top: '2%',
          textAlign: 'center',
          textStyle: { color: '#bdeee0', fontSize: 12 },
        },
        {
          text: `控制设备 在线数: ${data.ctrl.online}`,
          left: '73%',
          top: '2%',
          textAlign: 'center',
          textStyle: { color: '#bdeee0', fontSize: 12 },
        },
      ],
      series: [
        donut(data.sensing.online, data.sensing.offline, '27%'),
        donut(data.ctrl.online, data.ctrl.offline, '73%'),
      ],
    }
  }, [data])
  if (status.isError) return <div style={ALERT_ERROR_STYLE}>农联网平台暂不可用,请稍后重试</div>
  if (!option) return <Centered>暂无设备数据</Centered>
  return <ChartBox option={option} />
}

function HistoryChartPanel({ deviceId }: { deviceId: string }) {
  const history = useQuery({
    queryKey: screenKeys.deviceInfo.history(deviceId),
    queryFn: ({ signal }) => screenApi.deviceInfo.history(deviceId, signal),
  })
  const option = useMemo(() => {
    const h = history.data
    if (!h || h.Rows.length === 0 || h.ColumnNames.length === 0) return null
    const row: { SurveyName: string; Data: (number | null)[] } | undefined =
      h.Rows.find((r) => r.Data.some((v) => v != null)) ?? h.Rows[0]
    if (!row) return null
    const name = row.SurveyName.replace(/[\d#-]/g, '')
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 44, right: 10, top: 26, bottom: 40 },
      xAxis: {
        type: 'category',
        data: h.ColumnNames,
        axisLabel: { color: '#8fd8c6', fontSize: 9, rotate: 30 },
      },
      yAxis: {
        type: 'value',
        scale: true,
        name,
        nameTextStyle: { color: '#8fd8c6' },
        axisLabel: { color: '#8fd8c6', fontSize: 9 },
        splitLine: { lineStyle: { color: '#163f35' } },
      },
      series: [
        {
          type: 'line',
          smooth: true,
          data: row.Data,
          lineStyle: { color: '#e37fd4', width: 1.6 },
          itemStyle: { color: '#e37fd4' },
          symbol: 'none',
        },
      ],
    }
  }, [history.data])
  return (
    <Panel title="历史数据曲线">
      {history.isError ? (
        <Centered>历史数据加载失败</Centered>
      ) : !option ? (
        <Centered>暂无历史数据</Centered>
      ) : (
        <ChartBox option={option} />
      )}
    </Panel>
  )
}

function WarningsBarPanel({ deviceId }: { deviceId: string }) {
  const warnings = useQuery({
    queryKey: screenKeys.deviceInfo.warnings(deviceId),
    queryFn: ({ signal }) => screenApi.deviceInfo.warnings(deviceId, signal),
  })
  const option = useMemo(() => {
    const rows = (warnings.data ?? []).filter((w) => w.WarnsCount > 0)
    if (rows.length === 0) return null
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 40, right: 10, top: 14, bottom: 46 },
      xAxis: {
        type: 'category',
        data: rows.map((w) => w.SensorName),
        axisLabel: { color: '#8fd8c6', fontSize: 9, rotate: 30 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#8fd8c6', fontSize: 9 },
        splitLine: { lineStyle: { color: '#163f35' } },
      },
      series: [
        {
          type: 'bar',
          data: rows.map((w) => w.WarnsCount),
          itemStyle: { color: '#e8684a' },
          barMaxWidth: 14,
        },
      ],
    }
  }, [warnings.data])
  return (
    <Panel title="报警统计">
      {warnings.isError ? (
        <Centered>报警数据加载失败</Centered>
      ) : !option ? (
        <Centered>暂无报警</Centered>
      ) : (
        <ChartBox option={option} />
      )}
    </Panel>
  )
}

function RealtimePanel({ deviceId }: { deviceId: string; onSelectName: (name: string) => void }) {
  const realtime = useQuery({
    queryKey: screenKeys.deviceInfo.realtime(deviceId),
    queryFn: ({ signal }) => screenApi.deviceInfo.realtime(deviceId, signal),
  })
  const rows = (realtime.data ?? []).filter((r) => r.SurveyName !== '本地远程')
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'auto', padding: 4 }}>
      {realtime.isError ? (
        <div style={ALERT_ERROR_STYLE}>农联网平台暂不可用,请稍后重试</div>
      ) : (
        /* 紧凑原生表格:sticky 表头 */
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['传感器', '上报数值', '单位', '上报时间'].map((h) => (
                <th key={h} style={TH_STYLE}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.SurveyName} style={{ cursor: 'pointer' }}>
                <td style={{ ...TD_STYLE, color: '#bdeee0' }}>{r.SurveyName}</td>
                <td style={{ ...TD_STYLE, color: '#ffd76e' }}>{r.Value}</td>
                <td style={{ ...TD_STYLE, color: '#bdeee0' }}>{r.Unit ?? ''}</td>
                <td style={{ ...TD_STYLE, color: '#8fd8c6' }}>{formatDateTime(r.UpdateTime)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length === 0 && realtime.isSuccess && <Centered>暂无实时数据</Centered>}
    </div>
  )
}
