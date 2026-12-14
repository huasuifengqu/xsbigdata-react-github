/**
 * ECharts option 最小结构面(审查 TS M-3 收口):
 * 只声明仓内实际用到的字段,不追求复刻 echarts 完整类型(YAGNI)——新增字段先扩这里再消费。
 *
 * 检查模型:
 * - 字面量构造点以上下文类型收口(useMemo<EChartsOptionLike | null> / 带返回类型标注的纯函数),
 *   拼错字段名/类型立即编译红(对象字面量的多余属性检查);
 * - 本接口全部字段可选且**不带索引签名**,故既存 `Record<string, unknown>` 形态
 *   (lib/industryCharts 等弱类型源)天然可赋值、无需改动;待其收窄返回类型后自然获得同等检查。
 */

/** 通用文字样式(legend/title 共用最小面)。 */
export interface EChartsTextStyleLike {
  color?: string
  fontSize?: number
}

export interface EChartsTooltipLike {
  renderMode?: 'richText' | 'html'
  trigger?: string
  formatter?: string
  /** 轴类 tooltip 的数值格式化(ECharts 5+ valueFormatter):大数折万/补单位。 */
  valueFormatter?: (value: unknown) => string
}

export interface EChartsLegendLike {
  left?: string | number
  top?: string | number
  right?: string | number
  bottom?: string | number
  /** 'plain' | 'scroll' */
  type?: string
  textStyle?: EChartsTextStyleLike
}

/** 标题(单数或数组形式,设备屏双环各挂一条)。 */
export interface EChartsTitleLike {
  text?: string
  left?: string | number
  top?: string | number
  textAlign?: string
  textStyle?: EChartsTextStyleLike
}

export interface EChartsGridLike {
  left?: number | string
  right?: number | string
  top?: number | string
  bottom?: number | string
  containLabel?: boolean
}

export interface EChartsAxisLabelLike {
  color?: string
  fontSize?: number
  rotate?: number
  /** 数值轴标签格式化(仅数值轴用;类目轴保持默认)。 */
  formatter?: string | ((value: number) => string)
}

/** 直角坐标系轴(xAxis/yAxis 共用:类目轴带 data,数值轴带 scale/name)。 */
export interface EChartsAxisLike {
  /** 'category' | 'value' */
  type?: string
  name?: string
  data?: unknown[]
  inverse?: boolean
  splitLine?: { show?: boolean; lineStyle?: { color?: string } }
  scale?: boolean
  axisLabel?: EChartsAxisLabelLike
}

export interface EChartsItemStyleLike {
  color?: string
}

export interface EChartsLabelLike {
  show?: boolean
  position?: string
  fontSize?: number
  color?: string
  formatter?: string
}

/** series 元素最小面(bar/line/scatter/pie 已用字段的并集)。 */
export interface EChartsSeriesLike {
  showSymbol?: boolean
  id?: string
  name?: string
  /** 'bar' | 'line' | 'scatter' | 'pie' | … */
  type?: string
  z?: number
  data?: unknown[]
  coordinateSystem?: string
  smooth?: boolean
  symbol?: string
  symbolSize?: number | [number, number]
  symbolOffset?: [number, number]
  barMaxWidth?: number
  itemStyle?: EChartsItemStyleLike
  label?: EChartsLabelLike
  lineStyle?: { color?: string; width?: number }
  areaStyle?: EChartsItemStyleLike
}

export interface EChartsGeoLike {
  map?: string
  roam?: boolean
  silent?: boolean
  zoom?: number
  center?: [number, number]
  layoutCenter?: (string | number)[]
  layoutSize?: string | number
  aspectScale?: number
  itemStyle?: { areaColor?: string; borderColor?: string }
}

/** useChart / ChartBox 的 option 面(此前为 Record<string, unknown>,见文件头检查模型)。 */
export interface EChartsOptionLike {
  tooltip?: EChartsTooltipLike
  legend?: EChartsLegendLike
  title?: EChartsTitleLike | EChartsTitleLike[]
  grid?: EChartsGridLike
  /** 单轴或轴数组(用电屏等双 y 轴场景)。 */
  xAxis?: EChartsAxisLike | EChartsAxisLike[]
  yAxis?: EChartsAxisLike | EChartsAxisLike[]
  series?: EChartsSeriesLike[]
  geo?: EChartsGeoLike
}
