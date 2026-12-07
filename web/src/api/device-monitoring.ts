import type {
  ControlDeviceRow,
  MapNodeRow,
  SensorHistoryRow,
  ValveCommandResult,
} from '@shared/api/contracts/guards/screen.guards'
import { withSignal } from '@shared/api/http'
import { withGuard } from '@shared/api/schemas-loader'
import { http } from '../app/http'

type MapNodeFilters = Readonly<{
  industry?: string
  baseId?: number
  maxAgeHours?: number
}>

/** 监控中心、产业大屏、工作台和标定共用的设备请求。 */
export const deviceMonitoringApi = {
  mapNodes: (filters: MapNodeFilters = {}, signal?: AbortSignal) => {
    const path = '/api/industry-screen/map-nodes'
    const query = new URLSearchParams()
    if (filters.industry) query.set('industry', filters.industry)
    if (filters.baseId) query.set('baseId', String(filters.baseId))
    // 缺省走后端 24 小时窗口，工作台传 0 取不限时效的最后一条。
    if (filters.maxAgeHours !== undefined) query.set('maxAgeHours', String(filters.maxAgeHours))
    return withGuard(
      http.get<never, MapNodeRow[] | null>(
        query.size ? `${path}?${query}` : path,
        withSignal(signal),
      ),
      'screen',
      path,
      'MapNodeRow[]',
      (g) => g.isIndustryScreenMapNodesData,
    )
  },
  controlDevices: (industry?: string, signal?: AbortSignal) => {
    const path = '/api/industry-screen/control-devices'
    const url = industry ? `${path}?${new URLSearchParams({ industry })}` : path
    return withGuard(
      http.get<never, ControlDeviceRow[] | null>(url, withSignal(signal)),
      'screen',
      path,
      'ControlDeviceRow[]',
      (g) => g.isIndustryScreenControlDevicesData,
    )
  },
  sensorHistory: (sensorId: number, signal?: AbortSignal) => {
    const path = '/api/industry-screen/sensor-history'
    return withGuard(
      http.get<never, SensorHistoryRow | null>(`${path}?sensorId=${sensorId}`, withSignal(signal)),
      'screen',
      path,
      'SensorHistoryRow',
      (g) => g.isIndustryScreenSensorHistoryData,
    )
  },
  valveCommand: (deviceId: number, actOrder: 'AC-OPEN' | 'AC-CLOSE' | 'AC-STOP') =>
    http.post<never, ValveCommandResult | null>('/api/industry-screen/valve-command', {
      deviceId,
      actOrder,
    }),
}
