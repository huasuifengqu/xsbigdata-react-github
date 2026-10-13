import type { MachineryViewUrl } from '@shared/api/contracts/guards/devices.guards'
import type {
  ControlDeviceRow,
  DeviceStatusRow,
  MapNodeRow,
  MapPointRow,
  MonthCountRow,
  NameValueRow,
  PowerAlarmRow,
  SensorHistoryRow,
  SensorStatRow,
  ValveRow,
  WeatherRow,
} from '@shared/api/contracts/guards/screen.guards'
import { withSignal } from '@shared/api/http'
import { withGuard } from '@shared/api/schemas-loader'
import { http } from '../app/http'
import type { FarmlandConfig } from './admin'

/**
 * 大屏域(统计/产业屏/用电/设备信息/天气/农机代登)API。
 * 行类型凡生成侧有 schema 的一律来自生成契约(screen.guards),别名保历史名(R1-4 行类型退役);
 * statistics/device-info 两组端点文档返回匿名 Object/JsonElement 形状,生成侧无 schema,
 * 对应行类型保留手写(见各注释);farmland-config 与 admin.ts 同端点,共用该处手写形状。
 * GET 读路径载荷凡生成侧有入口守卫的经 withGuard 核形状(跨域端点各归其域,
 * 装载见 @shared/api/schemas-loader);statistics 组与 farmland-config/status 为匿名 object
 * 载荷,生成器不产守卫,直通豁免;valve-command 为写路径同豁免。
 */

// ---- 生成契约退役(别名保历史名) ----

/** 设备在线统计 = 生成契约 DeviceStatusRow。 */
export type DeviceStatus = DeviceStatusRow

/** 产业占地(name/area)= 生成契约 NameValueRow。 */
export type NameValue = NameValueRow

/** 地图打点(GET /api/industry-screen/map-points)= 生成契约 MapPointRow(与 admin.ts 同源)。 */
export type MapPoint = MapPointRow

/** 远程控制设备(GET /api/industry-screen/control-devices)= 生成契约 ControlDeviceRow。 */
export type ControlDevice = ControlDeviceRow

/** 传感器环境/土壤统计 = 生成契约 SensorStatRow。 */
export type SensorStat = SensorStatRow

/** 月度告警计数 = 生成契约 MonthCountRow。 */
export type MonthCount = MonthCountRow

export type { PowerAlarmRow, WeatherRow }

/** 阀门状态(GET /api/industry-screen/valve/{deviceId})= 生成契约 ValveRow。 */
export type ValveStateInfo = ValveRow

/** 监控节点(GET /api/industry-screen/map-nodes)= 生成契约 MapNodeRow(与 devices.ts 同源)。 */
export type MonitorNodeLike = MapNodeRow

// ---- 生成侧无 schema(statistics/device-info 端点文档为匿名形状),保留手写 ----

/** 产值排名(GET /api/statistics/output-rankings,匿名形状)。 */
export interface OutputRank {
  industry: string
  outputValue: number
}

/** 产业面积(GET /api/statistics/industry-areas,匿名形状)。 */
export interface IndustryArea {
  industry: string
  area: number
}

/** 年度走势(GET /api/statistics/annual-trends,匿名形状)。 */
export interface TrendRow {
  year: number
  outputValue: number
  yield: number
}

/** 用地占比(screen-overview 内嵌,匿名形状;与普查域 LandProportionRow 非同端点)。 */
export interface LandProportion {
  town: string
  area: number
}

/** 大屏总览(GET /api/statistics/screen-overview,匿名形状)。 */
export interface ScreenOverview {
  landProportions: LandProportion[]
  industryAreas: IndustryArea[]
  outputRankings: OutputRank[]
  entitiesDistribution: {
    byIndustry: { industry: string; count: number }[]
    byGeography: { geographyId: number; name: string; industry: string; count: number }[]
  }
  entitiesStats: { entityType: string; count: number }[]
}

/** 采集点分区(GET /api/device-info/collect-points,JsonElement 匿名形状)。 */
export interface CollectArea {
  title: string
  data: { deviceId: number; name: string; lon: number; lat: number }[]
}

/** 实时数据行(GET /api/device-info/realtime/{deviceId},JsonElement 匿名形状)。 */
export interface RealtimeRow {
  SurveyName: string
  Value: number | string
  Unit: string | null
  UpdateTime: string
}

/** 设备在线计数(GET /api/device-info/status/{deviceId},匿名形状)。 */
export interface DeviceStatusCount {
  sensing: { online: number; offline: number }
  ctrl: { online: number; offline: number }
}

/** 历史数据(GET /api/device-info/history/{deviceId},JsonElement 匿名形状)。 */
export interface HistoryData {
  ColumnNames: string[]
  Rows: { SurveyName: string; Data: (number | null)[] }[]
}

/** 告警记录(GET /api/device-info/warnings/{deviceId},JsonElement 匿名形状)。 */
export interface WarningRow {
  SensorName: string
  WarnsCount: number
  ErroMessage: string | null
}

/** 七大产业码表(产业子页 path 用产业码,单点在 @shared/domain/industries)。 */
export { INDUSTRY_META } from '@shared/domain/industries'

export const screenApi = {
  statistics: {
    // 豁免直通:statistics 组端点后端 ProducesEnvelope<object> 匿名形状,生成侧无可核守卫
    outputRankings: (signal?: AbortSignal) =>
      http.get<never, OutputRank[] | null>('/api/statistics/output-rankings', withSignal(signal)),
    industryAreas: (signal?: AbortSignal) =>
      http.get<never, IndustryArea[] | null>('/api/statistics/industry-areas', withSignal(signal)),
    annualTrends: (industry: string, signal?: AbortSignal) =>
      http.get<never, TrendRow[] | null>(
        `/api/statistics/annual-trends?${new URLSearchParams({ industry })}`,
        withSignal(signal),
      ),
    screenOverview: (signal?: AbortSignal) =>
      http.get<never, ScreenOverview | null>('/api/statistics/screen-overview', withSignal(signal)),
  },
  industryScreen: {
    // §2.7 审查修复:可选 industry 三处(device-status/alarm-monthly/control-devices)改
    // URLSearchParams 守卫式,空值时不出现查询串的原形状不变(同 mapNodes 的 sp.size 口径)
    deviceStatus: (industry?: string, signal?: AbortSignal) => {
      const sp = new URLSearchParams()
      if (industry) sp.set('industry', industry)
      return withGuard(
        http.get<never, DeviceStatus | null>(
          `/api/industry-screen/device-status${sp.size ? `?${sp}` : ''}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/device-status',
        'DeviceStatusRow',
        (g) => g.isIndustryScreenDeviceStatusData,
      )
    },
    alarmMonthly: (industry?: string, signal?: AbortSignal) => {
      const sp = new URLSearchParams()
      if (industry) sp.set('industry', industry)
      return withGuard(
        http.get<never, MonthCount[] | null>(
          `/api/industry-screen/alarm-monthly${sp.size ? `?${sp}` : ''}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/alarm-monthly',
        'MonthCountRow[]',
        (g) => g.isIndustryScreenAlarmMonthlyData,
      )
    },
    varietyOccupation: (industry: string, signal?: AbortSignal) =>
      withGuard(
        http.get<never, NameValue[] | null>(
          `/api/industry-screen/variety-occupation?${new URLSearchParams({ industry })}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/variety-occupation',
        'NameValueRow[]',
        (g) => g.isIndustryScreenVarietyOccupationData,
      ),
    environment: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, SensorStat[] | null>(
          '/api/industry-screen/environment',
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/environment',
        'SensorStatRow[]',
        (g) => g.isIndustryScreenEnvironmentData,
      ),
    soilMonthly: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, SensorStat[] | null>(
          '/api/industry-screen/soil-monthly',
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/soil-monthly',
        'SensorStatRow[]',
        (g) => g.isIndustryScreenSoilMonthlyData,
      ),
    controlDevices: (industry?: string, signal?: AbortSignal) => {
      const sp = new URLSearchParams()
      if (industry) sp.set('industry', industry)
      return withGuard(
        http.get<never, ControlDevice[] | null>(
          `/api/industry-screen/control-devices${sp.size ? `?${sp}` : ''}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/control-devices',
        'ControlDeviceRow[]',
        (g) => g.isIndustryScreenControlDevicesData,
      )
    },
    mapNodes: (
      q: { industry?: string; baseId?: number; maxAgeHours?: number } = {},
      signal?: AbortSignal,
    ): Promise<MonitorNodeLike[] | null> => {
      const sp = new URLSearchParams()
      if (q.industry) sp.set('industry', q.industry)
      if (q.baseId) sp.set('baseId', String(q.baseId))
      if (q.maxAgeHours !== undefined) sp.set('maxAgeHours', String(q.maxAgeHours))
      return withGuard(
        http.get<never, MonitorNodeLike[] | null>(
          `/api/industry-screen/map-nodes${sp.size ? `?${sp}` : ''}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/map-nodes',
        'MapNodeRow[]',
        (g) => g.isIndustryScreenMapNodesData,
      )
    },
    mapPoints: (industry: string, signal?: AbortSignal) =>
      withGuard(
        http.get<never, MapPoint[] | null>(
          `/api/industry-screen/map-points?${new URLSearchParams({ industry })}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/map-points',
        'MapPointRow[]',
        (g) => g.isIndustryScreenMapPointsData,
      ),
    // 豁免直通:后端 ProducesEnvelope<object> 匿名形状,生成侧无可核守卫(手写 FarmlandConfig 承载)
    farmlandConfig: (industry: string, signal?: AbortSignal) =>
      http.get<never, FarmlandConfig | null>(
        `/api/industry-screen/farmland-config?${new URLSearchParams({ industry })}`,
        withSignal(signal),
      ),
    sensorHistory: (sensorId: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, SensorHistoryRow | null>(
          `/api/industry-screen/sensor-history?sensorId=${sensorId}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/sensor-history',
        'SensorHistoryRow',
        (g) => g.isIndustryScreenSensorHistoryData,
      ),
    valve: (deviceId: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, ValveStateInfo | null>(
          `/api/industry-screen/valve/${deviceId}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/valve/{deviceId}',
        'ValveRow',
        (g) => g.isIndustryScreenValveByDeviceIdData,
      ),
    valveCommand: (deviceId: number, actOrder: 'AC-OPEN' | 'AC-CLOSE' | 'AC-STOP') =>
      http.post<never, { id: number } | null>('/api/industry-screen/valve-command', {
        deviceId,
        actOrder,
      }),
  },
  power: {
    alarms: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, PowerAlarmRow[] | null>('/api/power/alarms', withSignal(signal)),
        'screen',
        '/api/power/alarms',
        'PowerAlarmRow[]',
        (g) => g.isPowerAlarmsData,
      ),
  },
  deviceInfo: {
    collectPoints: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, CollectArea[] | null>(
          '/api/device-info/collect-points',
          withSignal(signal),
        ),
        'devices',
        '/api/device-info/collect-points',
        'JsonElement',
        (g) => g.isDeviceInfoCollectPointsData,
      ),
    realtime: (deviceId: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, RealtimeRow[] | null>(
          `/api/device-info/realtime/${deviceId}`,
          withSignal(signal),
        ),
        'devices',
        '/api/device-info/realtime/{deviceId}',
        'JsonElement',
        (g) => g.isDeviceInfoRealtimeByDeviceIdData,
      ),
    // 豁免直通:后端 ProducesEnvelope<object> 匿名形状,生成侧无可核守卫(手写 DeviceStatusCount 承载)
    status: (deviceId: number, signal?: AbortSignal) =>
      http.get<never, DeviceStatusCount | null>(
        `/api/device-info/status/${deviceId}`,
        withSignal(signal),
      ),
    history: (deviceId: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, HistoryData | null>(
          `/api/device-info/history/${deviceId}`,
          withSignal(signal),
        ),
        'devices',
        '/api/device-info/history/{deviceId}',
        'JsonElement',
        (g) => g.isDeviceInfoHistoryByDeviceIdData,
      ),
    warnings: (deviceId: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, WarningRow[] | null>(
          `/api/device-info/warnings/${deviceId}`,
          withSignal(signal),
        ),
        'devices',
        '/api/device-info/warnings/{deviceId}',
        'JsonElement',
        (g) => g.isDeviceInfoWarningsByDeviceIdData,
      ),
  },
  weather: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, WeatherRow | null>('/api/weather', withSignal(signal)),
      'screen',
      '/api/weather',
      'WeatherRow',
      (g) => g.isWeatherData,
    ),
  machinery: {
    viewUrl: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, MachineryViewUrl | null>('/api/machinery/view-url', withSignal(signal)),
        'devices',
        '/api/machinery/view-url',
        'MachineryViewUrl',
        (g) => g.isMachineryViewUrlData,
      ),
  },
}
