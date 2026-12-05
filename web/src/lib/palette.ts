/**
 * 图表与少量固定语义色的单源(ECharts canvas 读不到 CSS 变量,只能给字面量;
 * 组件形态色仍走 antd token,不在此列)。原先散落在工作台内联的十几处色值收敛到这里,
 * 换肤/调色只改一处。
 */

/** 图表系列色(产业维度按序取用,超长循环)。 */
export const CHART_SERIES = [
  '#5B8FF9',
  '#5AD8A6',
  '#F6BD16',
  '#E8684A',
  '#6DC8EC',
  '#9270CA',
  '#FF9D4D',
] as const

/** 指标卡数值主色(常规量)与警示色(报警类)。 */
export const METRIC_ACCENT = '#3b9ffb'
export const METRIC_WARN = '#ff8400'

/** 实时读数行底色(青绿,沿用老版读数卡观感)。 */
export const LIVE_ROW_BG = '#0ac8b6'

/** 报警月柱色。 */
export const ALARM_BAR = '#409eff'

/** 园区视频未接入时的深色占位底(明暗主题下都应保持"黑屏"观感)。 */
export const VIDEO_PLACEHOLDER_BG = '#111827'
