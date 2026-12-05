import { screenApi } from '@/api/screen'

import { useTMap } from '@/hooks/useTMap'

import { bd09ToGcj02, loadTMap } from '@/lib/tmap'

import { screenKeys } from '@shared/api/queries'

import { formatDate } from '@shared/utils/format'

import { useQuery } from '@tanstack/react-query'

import { useEffect, useMemo, type CSSProperties } from 'react'

import { ChartBox, Panel } from './parts'

import { ScreenWeatherBar } from './ScreenWeatherBar'

/** 紧凑表头单元格内联样式:#e0e0e0 分隔线。 */
const TH_STYLE: CSSProperties = {
  padding: '6px 4px',
  borderBottom: '1px solid #e0e0e0',
  fontSize: 11,
  lineHeight: '24px',
  fontWeight: 500,
  textAlign: 'left',
  color: '#8fd8c6',
}
const tdStyle = (color: string): CSSProperties => ({
  padding: '6px 4px',
  borderBottom: '1px solid #e0e0e0',
  fontSize: 11,
  lineHeight: '20px',
  color,
})

/** 箱变演示数据(页面右上角有"演示数据"角标)。 */
const POWER_METRICS = [
  { label: '总负荷 100Kv', value: '正常' },
  { label: '安全运行天数', value: '88' },
  { label: '设备在线', value: '100%' },
  { label: '保护动作', value: '0' },
  { label: '开关变位', value: '0' },
  { label: '越限报警', value: '0' },
  { label: '报警', value: '0' },
  { label: '告警', value: '0' },
  { label: '事故', value: '0' },
]
const MONTH_ELECTRICITY = {
  months: ['5月', '6月', '7月', '8月', '9月'],
  values: [1211, 1302, 1734, 1734, 400],
}
const VOLTAGE_CURVE = {
  months: ['5月', '6月', '7月', '8月', '9月'],
  values: [10.2, 10.4, 10.1, 10.5, 10.3],
}
const LOAD_CURVE = {
  days: ['9/14', '9/15', '9/16', '9/17', '9/18', '9/19', '9/20'],
  max: [210, 190, 205, 220, 200, 215, 208],
  min: [80, 75, 90, 95, 85, 92, 88],
}
const RONGXU_ANALYSIS = {
  days: ['9/14', '9/15', '9/16', '9/17', '9/18', '9/19', '9/20'],
  demand: [180, 170, 185, 200, 178, 195, 188],
  load: [210, 190, 205, 220, 200, 215, 208],
}

/** 箱变点位(BD-09,演示写死;label 箱变1..6)。 */
const BOX_STATIONS = [
  { label: '箱变1', lng: 120.463, lat: 31.642 },
  { label: '箱变2', lng: 120.47, lat: 31.639 },
  { label: '箱变3', lng: 120.476294, lat: 31.636173 },
  { label: '箱变4', lng: 120.482, lat: 31.633 },
  { label: '箱变5', lng: 120.489, lat: 31.638 },
  { label: '箱变6', lng: 120.468, lat: 31.63 },
]
const BOX_MAP_CENTER_BD09: [number, number] = [120.476294, 31.636173]

/** 综合用电大屏:演示指标/四图 + 老 BI 报警列表 + 腾讯卫星地图箱变点。 */
export function PowerScreen() {
  const alarms = useQuery({
    queryKey: screenKeys.powerAlarms(),
    queryFn: ({ signal }) => screenApi.power.alarms(signal),
  })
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
        {/* 左栏:指标卡 + 月度用电 + 电压曲线 */}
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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
            {POWER_METRICS.slice(0, 6).map((m) => (
              <StatCard key={m.label} label={m.label} value={m.value} />
            ))}
          </div>
          <Panel title="月度用电量(kWh)">
            <SimpleBar
              months={MONTH_ELECTRICITY.months}
              values={MONTH_ELECTRICITY.values}
              colors={['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de']}
            />
          </Panel>
          <Panel title="电压曲线(kV)">
            <SimpleLine
              months={VOLTAGE_CURVE.months}
              values={VOLTAGE_CURVE.values}
              color="#45e0b0"
            />
          </Panel>
        </div>

        {/* 中栏:腾讯地图 */}
        <Panel style={{ flexGrow: 1, minWidth: 0 }}>
          <PowerMap />
        </Panel>

        {/* 右栏:其余指标 + 容需分析 + 报警列表 */}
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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
            {POWER_METRICS.slice(6).map((m) => (
              <StatCard key={m.label} label={m.label} value={m.value} />
            ))}
          </div>
          <Panel title="负载变化(kW)">
            <DualLine days={LOAD_CURVE.days} max={LOAD_CURVE.max} min={LOAD_CURVE.min} />
          </Panel>
          <Panel title="容需分析">
            <RongXuBar
              days={RONGXU_ANALYSIS.days}
              demand={RONGXU_ANALYSIS.demand}
              load={RONGXU_ANALYSIS.load}
            />
          </Panel>
          <Panel title="报警信息">
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                paddingRight: 8,
                paddingTop: 4,
              }}
            >
              {/* "演示数据"角标:描边圆角胶囊 */}
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  height: 24,
                  borderRadius: 16,
                  border: '1px solid #5d7092',
                  color: '#ffd76e',
                  fontSize: 12,
                  padding: '0 7px',
                }}
              >
                演示数据
              </span>
            </div>
            <div
              style={{
                position: 'absolute',
                inset: '30px 0 0 0',
                overflow: 'auto',
                padding: '0 8px',
              }}
            >
              {alarms.isError ? (
                <div style={{ fontSize: 12, color: '#e8684a' }}>老 BI 接口暂不可用,请稍后重试</div>
              ) : (
                /* 紧凑原生表格 */
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {['厂站', '通道', '设备', '记录时间'].map((h) => (
                        <th key={h} style={TH_STYLE}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(alarms.data ?? []).map((a, i) => (
                      <tr
                        key={`${a.stationName}-${a.channelName}-${a.deviceName}-${a.logTime ?? i}`}
                      >
                        <td style={tdStyle('#bdeee0')}>{a.stationName}</td>
                        <td style={tdStyle('#bdeee0')}>{a.channelName}</td>
                        <td style={tdStyle('#bdeee0')}>{a.deviceName}</td>
                        {/* logTime 类型声明为 string 但老 BI 接口可能给空,走格式化兜底防运行期崩溃 */}
                        <td style={tdStyle('#8fd8c6')}>{formatDate(a.logTime)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  )
}

function PowerMap() {
  const { containerRef, mapRef, error, ready } = useTMap(BOX_MAP_CENTER_BD09, 15)
  // 地图就绪后建 6 个箱变 marker(pin 图钉)+ 名称 label(坐标 BD-09 → GCJ-02)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    let disposed = false
    const overlays: { destroy?: () => void }[] = []
    void (async () => {
      const TMap = await loadTMap()
      if (disposed) return
      const geometries = BOX_STATIONS.map((s) => {
        const [lng, lat] = bd09ToGcj02(s.lng, s.lat)
        return {
          id: s.label,
          styleId: 'pin',
          position: new TMap.LatLng(lat, lng),
          properties: { label: s.label },
          content: s.label,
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
        },
        geometries,
      })
      const label = new TMap.MultiLabel({
        map,
        styles: {
          name: new TMap.LabelStyle({
            color: '#ffffff',
            size: 14,
            offsetY: 10,
            verticalAlignment: 'top',
          }),
        },
        geometries: geometries.map((g) => ({ ...g, styleId: 'name', content: g.content })),
      })
      overlays.push(marker, label)
    })()
    return () => {
      disposed = true
      overlays.forEach((o) => o.destroy?.())
    }
  }, [ready, mapRef])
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

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        backgroundColor: 'rgba(8,35,29,0.92)',
        border: '1px solid rgba(44,110,92,0.55)',
        borderRadius: 4,
        padding: '6px 0',
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 15, color: '#ffd76e' }}>{value}</div>
      <div style={{ fontSize: 10, color: '#8fd8c6' }}>{label}</div>
    </div>
  )
}

const AXIS = {
  xAxisLabel: { color: '#8fd8c6', fontSize: 10 },
  yAxisLabel: { color: '#8fd8c6', fontSize: 10 },
  splitLine: { lineStyle: { color: '#163f35' } },
}

function SimpleBar({
  months,
  values,
  colors,
}: {
  months: string[]
  values: number[]
  colors: string[]
}) {
  const option = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      grid: { left: 44, right: 10, top: 16, bottom: 22 },
      xAxis: { type: 'category', data: months, axisLabel: AXIS.xAxisLabel },
      yAxis: { type: 'value', axisLabel: AXIS.yAxisLabel, splitLine: AXIS.splitLine },
      series: [
        {
          type: 'bar',
          data: values.map((v, i) => ({
            value: v,
            itemStyle: { color: colors[i % colors.length] },
          })),
          barMaxWidth: 22,
        },
      ],
    }),
    [months, values, colors],
  )
  return <ChartBox option={option} />
}

function SimpleLine({
  months,
  values,
  color,
}: {
  months: string[]
  values: number[]
  color: string
}) {
  const option = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      grid: { left: 44, right: 10, top: 16, bottom: 22 },
      xAxis: { type: 'category', data: months, axisLabel: AXIS.xAxisLabel },
      yAxis: { type: 'value', scale: true, axisLabel: AXIS.yAxisLabel, splitLine: AXIS.splitLine },
      series: [
        {
          type: 'line',
          smooth: true,
          data: values,
          lineStyle: { color, width: 2 },
          itemStyle: { color },
        },
      ],
    }),
    [months, values, color],
  )
  return <ChartBox option={option} />
}

function DualLine({ days, max, min }: { days: string[]; max: number[]; min: number[] }) {
  const option = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      legend: { textStyle: { color: '#8fd8c6', fontSize: 10 }, top: 0 },
      grid: { left: 44, right: 10, top: 26, bottom: 22 },
      xAxis: { type: 'category', data: days, axisLabel: AXIS.xAxisLabel },
      yAxis: { type: 'value', scale: true, axisLabel: AXIS.yAxisLabel, splitLine: AXIS.splitLine },
      series: [
        {
          type: 'line',
          name: '最高',
          smooth: true,
          data: max,
          lineStyle: { color: 'rgba(204,3,3,1)', width: 1.6 },
          itemStyle: { color: 'rgba(204,3,3,1)' },
        },
        {
          type: 'line',
          name: '最低',
          smooth: true,
          data: min,
          lineStyle: { color: 'rgba(114,230,47,1)', width: 1.6 },
          itemStyle: { color: 'rgba(114,230,47,1)' },
        },
      ],
    }),
    [days, max, min],
  )
  return <ChartBox option={option} />
}

function RongXuBar({ days, demand, load }: { days: string[]; demand: number[]; load: number[] }) {
  const option = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      legend: { textStyle: { color: '#8fd8c6', fontSize: 10 }, top: 0 },
      grid: { left: 44, right: 44, top: 26, bottom: 22 },
      xAxis: { type: 'category', data: days, axisLabel: AXIS.xAxisLabel },
      yAxis: [
        {
          type: 'value',
          name: 'kW',
          min: 0,
          max: 250,
          interval: 50,
          axisLabel: AXIS.yAxisLabel,
          splitLine: AXIS.splitLine,
        },
        {
          type: 'value',
          name: 'kVA',
          min: 0,
          max: 250,
          interval: 50,
          axisLabel: AXIS.yAxisLabel,
          splitLine: { show: false },
        },
      ],
      series: [
        {
          type: 'bar',
          name: '日最大需量',
          data: demand,
          itemStyle: { color: '#5470c6' },
          barMaxWidth: 12,
        },
        {
          type: 'bar',
          name: '日最大负荷',
          yAxisIndex: 1,
          data: load,
          itemStyle: { color: '#91cc75' },
          barMaxWidth: 12,
        },
      ],
    }),
    [days, demand, load],
  )
  return <ChartBox option={option} />
}
