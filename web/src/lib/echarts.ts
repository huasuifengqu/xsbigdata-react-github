// ECharts 按需入口:按需注册替代全量 import(全量 dev 预构建 10MB+,
// 生产也无法摇树)。用到新图表类型在此补充注册。
import {
  BarChart,
  EffectScatterChart,
  LinesChart,
  LineChart,
  PieChart,
  ScatterChart,
} from 'echarts/charts'
import {
  GeoComponent,
  GraphicComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components'
import * as echarts from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  EffectScatterChart,
  LinesChart,
  GeoComponent,
  GraphicComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  CanvasRenderer,
])

export default echarts
