import type { MachineryViewUrl } from '@shared/api/contracts/guards/devices.guards'
import type {
  DeviceInfoCollectArea,
  DeviceInfoStatusCount,
} from '@shared/api/contracts/guards/devices.guards'
import type {
  ControlDeviceRow,
  DeviceStatusRow,
  FarmlandConfigView,
  MapNodeRow,
  MapPointRow,
  MonthCountRow,
  NameValueRow,
  PowerAlarmRow,
  SensorHistoryRow,
  SensorStatRow,
  StatisticsAnnualTrendRow,
  StatisticsIndustryAreaRow,
  StatisticsOutputRankingRow,
  StatisticsScreenOverview,
  ValveCommandHistoryRow,
  ValveCommandResult,
  ValveRow,
  WeatherRow,
} from '@shared/api/contracts/guards/screen.guards'
import { withSignal } from '@shared/api/http'
import { withGuard } from '@shared/api/schemas-loader'
import { http } from '../app/http'
import { toFarmlandConfig } from './admin'

/**
 * 大屏域(统计/产业屏/用电/设备信息/天气/农机代登)API。
 * 行类型凡生成侧有 schema 的一律来自生成契约(screen.guards/devices.guards),别名保历史名(R1-4 行类型退役);
 * statistics 组已由后端具名 record 补全 schema(B1),行类型改由生成契约派生;
 * device-info 的 realtime/history/warnings 是上游 AppendData 透传(JsonElement),对应行类型保留手写;
 * farmland-config 与 admin.ts 同端点,共用该处生成契约派生形状。
 * GET 读路径载荷凡生成侧有入口守卫的经 withGuard 核形状(跨域端点各归其域,
 * 装载见 @shared/api/schemas-loader);valve-command 为写路径豁免。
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

/** S4-01 单阀命令历史行(含待核对/作废/裁定留痕)。 */
export type ValveCommandHistory = ValveCommandHistoryRow

/** 监控节点(GET /api/industry-screen/map-nodes)= 生成契约 MapNodeRow(与 devices.ts 同源)。 */
export type MonitorNodeLike = MapNodeRow

// ---- 统计组(已补 schema,别名保历史名) ----

/** 产值排名(GET /api/statistics/output-rankings)= 生成契约 StatisticsOutputRankingRow。 */
export type OutputRank = StatisticsOutputRankingRow

/** 产业面积(GET /api/statistics/industry-areas)= 生成契约 StatisticsIndustryAreaRow。 */
export type IndustryArea = StatisticsIndustryAreaRow

/** 年度走势(GET /api/statistics/annual-trends)= 生成契约 StatisticsAnnualTrendRow。 */
export type TrendRow = StatisticsAnnualTrendRow

/** 大屏总览(GET /api/statistics/screen-overview)= 生成契约 StatisticsScreenOverview。 */
export type ScreenOverview = StatisticsScreenOverview

// ---- 生成契约派生(别名保历史名)与上游透传手写形状 ----

/** 采集点分区(GET /api/device-info/collect-points)= 生成契约 DeviceInfoCollectArea。 */
export type CollectArea = DeviceInfoCollectArea

/** 设备在线计数(GET /api/device-info/status/{deviceId})= 生成契约 DeviceInfoStatusCount。 */
export type DeviceStatusCount = DeviceInfoStatusCount

// ---- 上游 AppendData 透传(JsonElement,契约无法静态描述),保留手写 ----

/** 实时数据行(GET /api/device-info/realtime/{deviceId},上游透传,字段沿用平台 PascalCase)。 */
export interface RealtimeRow {
  SurveyName: string
  Value: number | string
  Unit: string | null
  UpdateTime: string
}

/** 历史数据(GET /api/device-info/history/{deviceId},上游透传,字段沿用平台 PascalCase)。 */
export interface HistoryData {
  ColumnNames: string[]
  Rows: { SurveyName: string; Data: (number | null)[] }[]
}

/** 告警记录(GET /api/device-info/warnings/{deviceId},上游透传,字段沿用平台 PascalCase)。 */
export interface WarningRow {
  SensorName: string
  WarnsCount: number
  ErroMessage: string | null
}

/** 七大产业码表(产业子页 path 用产业码,单点在 @shared/domain/industries)。 */
export { INDUSTRY_META } from '@shared/domain/industries'

export const screenApi = {
  statistics: {
    outputRankings: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, OutputRank[] | null>('/api/statistics/output-rankings', withSignal(signal)),
        'screen',
        '/api/statistics/output-rankings',
        'StatisticsOutputRankingRow[]',
        (g) => g.isStatisticsOutputRankingsData,
      ),
    industryAreas: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, IndustryArea[] | null>(
          '/api/statistics/industry-areas',
          withSignal(signal),
        ),
        'screen',
        '/api/statistics/industry-areas',
        'StatisticsIndustryAreaRow[]',
        (g) => g.isStatisticsIndustryAreasData,
      ),
    annualTrends: (industry: string, signal?: AbortSignal) =>
      withGuard(
        http.get<never, TrendRow[] | null>(
          `/api/statistics/annual-trends?${new URLSearchParams({ industry })}`,
          withSignal(signal),
        ),
        'screen',
        '/api/statistics/annual-trends',
        'StatisticsAnnualTrendRow[]',
        (g) => g.isStatisticsAnnualTrendsData,
      ),
    screenOverview: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, ScreenOverview | null>(
          '/api/statistics/screen-overview',
          withSignal(signal),
        ),
        'screen',
        '/api/statistics/screen-overview',
        'StatisticsScreenOverview',
        (g) => g.isStatisticsScreenOverviewData,
      ),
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
    farmlandConfig: (industry: string, signal?: AbortSignal) =>
      withGuard(
        http.get<never, FarmlandConfigView | null>(
          `/api/industry-screen/farmland-config?${new URLSearchParams({ industry })}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/farmland-config',
        'FarmlandConfigView',
        (g) => g.isIndustryScreenFarmlandConfigData,
      ).then(toFarmlandConfig),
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
      http.post<never, ValveCommandResult | null>('/api/industry-screen/valve-command', {
        deviceId,
        actOrder,
      }),
    /** S4-01:单阀命令历史(含待核对、作废与裁定留痕)。 */
    valveCommands: (deviceId: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, ValveCommandHistoryRow[] | null>(
          `/api/industry-screen/valve/${deviceId}/commands?limit=10`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/valve/{deviceId}/commands',
        'ValveCommandHistoryRow[]',
        (g) => g.isIndustryScreenValveByDeviceIdCommandsData,
      ),
    /** S4-01:待核对命令的授权裁定(必须留依据)。 */
    valveAdjudicate: (commandId: number, outcome: 'success' | 'failure', basis: string) =>
      http.post<never, ValveCommandResult | null>(
        `/api/industry-screen/valve-command/${commandId}/adjudicate`,
        { outcome, basis },
      ),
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
        'DeviceInfoCollectArea[]',
        (g) => g.isDeviceInfoCollectPointsData,
      ),
    realtime: (deviceId: string, signal?: AbortSignal) =>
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
    status: (deviceId: string, signal?: AbortSignal) =>
      withGuard(
        http.get<never, DeviceStatusCount | null>(
          `/api/device-info/status/${deviceId}`,
          withSignal(signal),
        ),
        'devices',
        '/api/device-info/status/{deviceId}',
        'DeviceInfoStatusCount',
        (g) => g.isDeviceInfoStatusByDeviceIdData,
      ),
    history: (deviceId: string, signal?: AbortSignal) =>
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
    warnings: (deviceId: string, signal?: AbortSignal) =>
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
