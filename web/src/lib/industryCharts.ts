/**
 * 产业详情大屏的 chart option 构建纯函数(R3-4):输入数据、输出 ECharts option 对象字面量,
 * 页面只做编排传参。所有 option 与打点 series 字面量逐字段搬运自原
 * IndustryDetailScreen.tsx 的内联构建(零行为变化,不做"顺手优化")。
 * 与 lib/farmland.ts 同约定:纯函数、零副作用、零 IO。
 */

/** 打点行结构(map-nodes/map-points 行型的图表视角最小形状,@/api/screen 行型结构兼容)。 */
export interface ChartMapNodeLike {
  name: string
  nodeType: string
  lng: number | string
  lat: number | string
}
export interface ChartMapPointLike {
  name: string
  lng: number | string
  lat: number | string
  onOff?: boolean | null
}

/** 农田图层打点图标(/img/screen/farmland 下 webp 资产,ECharts symbol 的 image:// 形式)。 */
const ICON_BASE = '/img/screen/farmland'
export const nodeIconFor = (nodeType: string | null | undefined): string => {
  const t = nodeType ?? ''
  if (t.includes('水质')) return `${ICON_BASE}/icon-water.webp`
  if (t.includes('气象')) return `${ICON_BASE}/icon-weather.webp`
  if (t.includes('土壤')) return `${ICON_BASE}/icon-soil.webp`
  return `${ICON_BASE}/icon-iot.webp`
}
export const ICON_CAMERA = `${ICON_BASE}/icon-camera.webp`
export const ICON_VALVE_ON = `${ICON_BASE}/icon-valve-on.webp`
export const ICON_VALVE_OFF = `${ICON_BASE}/icon-valve-off.webp`

/** 种类占比环图(空数据返回 null,交由 ChartBox 呈现空态)。 */
export function varietyPieOption(
  data: readonly { name: string; area: number }[],
): Record<string, unknown> | null {
  if (data.length === 0) return null
  return {
    tooltip: { trigger: 'item', formatter: '{b}: {c} 亩({d}%)' },
    legend: { bottom: 0, type: 'scroll', textStyle: { color: '#fff', fontSize: 12 } },
    series: [
      {
        type: 'pie',
        radius: ['30%', '62%'],
        center: ['50%', '42%'],
        data: data.map((d, i) => ({
          name: d.name,
          value: d.area,
          itemStyle: {
            color: [
              '#5B8FF9',
              '#5AD8A6',
              '#F6BD16',
              '#E8684A',
              '#6DC8EC',
              '#9270CA',
              '#FF9D4D',
              '#5D7092',
              '#269A99',
            ][i % 9],
          },
        })),
      },
    ],
  }
}

/** 设备状态双环(传感/控制在线离线;数据缺席或总数为 0 返回 null)。 */
export function deviceDonutsOption(
  data:
    | {
        sensorOnline: number
        sensorOffline: number
        controllerOnline: number
        controllerOffline: number
      }
    | null
    | undefined,
): Record<string, unknown> | null {
  if (!data) return null
  const total =
    data.sensorOnline + data.sensorOffline + data.controllerOnline + data.controllerOffline
  if (total === 0) return null
  const pairs = [
    {
      label: '传感设备',
      cx: '27%',
      online: data.sensorOnline,
      offline: data.sensorOffline,
      color: '#e8a3eb',
    },
    {
      label: '控制设备',
      cx: '73%',
      online: data.controllerOnline,
      offline: data.controllerOffline,
      color: '#a6ecea',
    },
  ]
  return {
    tooltip: { trigger: 'item' },
    title: pairs.flatMap((p) =>
      ['离线数 ' + p.offline, '在线数 ' + p.online, p.label].map((text, i) => ({
        text,
        left: p.cx,
        top: ['5%', '72%', '87%'][i],
        textAlign: 'center',
        textStyle: { color: '#e6ffff', fontSize: 12 },
      })),
    ),
    series: pairs.map((p) => ({
      type: 'pie',
      radius: ['23%', '47%'],
      center: [p.cx, '46%'],
      label: { show: false },
      data: [
        { name: '在线', value: p.online, itemStyle: { color: p.color } },
        { name: '离线', value: p.offline, itemStyle: { color: '#506769' } },
      ],
    })),
  }
}

function barGradient(i: number) {
  const stops = [
    ['#fd8c8c', '#f92323'],
    ['#f9c090', '#e36701'],
    ['#f7e487', '#d3ab08'],
    ['#bdfdac', '#24a901'],
    ['#9ffdeb', '#00bd98'],
    ['#01ccfe', '#1268f3'],
  ]
  const [from, to] = stops[i % stops.length]!
  return {
    type: 'linear',
    x: 0,
    y: 0,
    x2: 1,
    y2: 0,
    colorStops: [
      { offset: 0, color: from },
      { offset: 1, color: to },
    ],
  }
}

/** 报警月统计柱图(空数据返回 null)。 */
export function alarmMonthlyBarOption(
  data: readonly { month: string; count: number }[],
): Record<string, unknown> | null {
  if (data.length === 0) return null
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 12, right: 12, top: 14, bottom: 14, containLabel: true },
    xAxis: {
      type: 'category',
      data: data.map((d) => d.month),
      axisLabel: { color: '#fff', fontSize: 12 },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: '#fff', fontSize: 12, formatter: '{value}次' },
      splitLine: { lineStyle: { color: 'rgba(238,238,238,.17)' } },
    },
    series: [
      {
        type: 'bar',
        data: data.map((d) => d.count),
        itemStyle: { color: ({ dataIndex }: { dataIndex: number }) => barGradient(dataIndex) },
        barWidth: '58%',
      },
    ],
  }
}

/** 品种产量预测柱图(空数据返回 null)。 */
export function yieldBarOption(
  data: readonly { year: number; yield: number; unit: string }[],
): Record<string, unknown> | null {
  if (data.length === 0) return null
  return {
    tooltip: { trigger: 'axis', renderMode: 'richText', formatter: `{b0}年 {c0} ${data[0]?.unit}` },
    grid: { left: 8, right: 10, top: 16, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: data.map((d) => String(d.year)),
      axisLabel: { color: '#fff', fontSize: 12 },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: '#fff', fontSize: 12, formatter: '{value}' + (data[0]?.unit ?? '') },
      splitLine: { lineStyle: { color: 'rgba(238,238,238,.17)' } },
    },
    series: [
      {
        type: 'bar',
        data: data.map((d) => d.yield),
        itemStyle: { color: ({ dataIndex }: { dataIndex: number }) => barGradient(dataIndex) },
        barWidth: '60%',
      },
    ],
  }
}

/** 传感器历史曲线(近 7 天;空数据返回 null)。 */
export function sensorHistoryOption(
  points: readonly { time: string; value: number }[],
  name: string,
  unit: string | null,
): Record<string, unknown> | null {
  if (points.length === 0) return null
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 6, right: 15, top: 14, bottom: 6, containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: points.map((p) => p.time.replace('T', ' ').slice(5, 16)),
      axisLabel: {
        color: '#fff',
        fontSize: 12,
        hideOverlap: true,
        formatter: (value: string) => value.replace(' ', '\n'),
      },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: '#fff', fontSize: 12, formatter: '{value}' + (unit ?? '') },
      splitLine: { lineStyle: { color: 'rgba(238,238,238,.13)' } },
    },
    series: [
      {
        name,
        type: 'line',
        showSymbol: points.length === 1,
        smooth: false,
        data: points.map((p) => p.value),
        lineStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: '#00d8ff' },
              { offset: 1, color: '#1366f1' },
            ],
          },
          width: 1.7,
        },
        itemStyle: { color: '#14baff' },
      },
    ],
  }
}

/** 农田底图的 geo 基座 option(锡山地图静默层;贴图与打点由页面经 setOption 追加)。 */
export function farmlandGeoOption(): Record<string, unknown> {
  return {
    geo: {
      map: 'xishan',
      roam: false,
      silent: true,
      layoutCenter: ['50%', '50%'],
      layoutSize: '82%',
      aspectScale: 0.851,
      itemStyle: { areaColor: 'transparent', borderColor: 'transparent' },
    },
    series: [],
  }
}

/** 监控节点打点 series(图标按节点类型分流:水质/气象/土壤/物联)。 */
export function nodeScatterSeries(
  nodes: readonly ChartMapNodeLike[],
  nodeOffsets: readonly [number, number][],
): Record<string, unknown> {
  return {
    id: 'nodes',
    type: 'scatter',
    coordinateSystem: 'geo',
    z: 3,
    symbol: (_value: unknown, params: { data?: { raw?: ChartMapNodeLike } }) =>
      `image://${nodeIconFor(params.data?.raw?.nodeType)}`,
    symbolSize: [110, 97],
    symbolKeepAspect: true,
    data: nodes.map((n, i) => ({
      name: n.name,
      value: [n.lng, n.lat],
      symbolOffset: nodeOffsets[i],
      raw: n,
    })),
  }
}

/** 摄像机打点 series(点击进播放)。 */
export function cameraScatterSeries(
  cameras: readonly ChartMapPointLike[],
  cameraOffsets: readonly [number, number][],
): Record<string, unknown> {
  return {
    id: 'cameras',
    type: 'scatter',
    coordinateSystem: 'geo',
    z: 3,
    symbol: `image://${ICON_CAMERA}`,
    symbolSize: [90, 80],
    symbolKeepAspect: true,
    data: cameras.map((p, i) => ({
      name: p.name,
      value: [p.lng, p.lat],
      symbolOffset: cameraOffsets[i],
      raw: p,
    })),
  }
}

/** 灌溉控制阀打点 series(图标按当前开关态分流)。 */
export function controlScatterSeries(
  controls: readonly ChartMapPointLike[],
): Record<string, unknown> {
  return {
    id: 'controls',
    type: 'scatter',
    coordinateSystem: 'geo',
    z: 3,
    symbol: (_value: unknown, params: { data?: { raw?: ChartMapPointLike } }) =>
      `image://${params.data?.raw?.onOff ? ICON_VALVE_ON : ICON_VALVE_OFF}`,
    symbolSize: [36, 36],
    symbolKeepAspect: true,
    data: controls.map((p) => ({ name: p.name, value: [p.lng, p.lat], raw: p })),
  }
}
