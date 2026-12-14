import type { PagedResultOfReadingRow } from '@shared/api/contracts/guards/devices.guards'
import type {
  DeviceScreenOverview,
  DeviceScreenDeviceRow,
  DeviceScreenDeviceDetail,
  DeviceScreenReadings,
  DeviceScreenMonthlyStatRow,
} from '@shared/api/contracts/guards/screen.guards'
import { withSignal } from '@shared/api/http'
import { withGuard } from '@shared/api/schemas-loader'
import { http } from '../app/http'

export const localDeviceApi = {
  raw: (sensorId: number, page: number, from: string, to: string, signal?: AbortSignal) => {
    const sp = new URLSearchParams({
      sensorId: String(sensorId),
      page: String(page),
      pageSize: '20',
      from,
      to,
    })
    return withGuard(
      http.get<never, PagedResultOfReadingRow>(`/api/sensor-readings?${sp}`, withSignal(signal)),
      'devices',
      '/api/sensor-readings',
      'PagedResultOfReadingRow',
      (g) => g.isSensorReadingsData,
    )
  },
  overview: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, DeviceScreenOverview>(`/api/device-screen/overview`, withSignal(signal)),
      'screen',
      '/api/device-screen/overview',
      'DeviceScreenOverview',
      (g) => g.isDeviceScreenOverviewData,
    ),
  devices: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, DeviceScreenDeviceRow[]>(`/api/device-screen/devices`, withSignal(signal)),
      'screen',
      '/api/device-screen/devices',
      'DeviceScreenDeviceRow[]',
      (g) => g.isDeviceScreenDevicesData,
    ),
  detail: (id: number, signal?: AbortSignal) =>
    withGuard(
      http.get<never, DeviceScreenDeviceDetail>(
        `/api/device-screen/device/${id}`,
        withSignal(signal),
      ),
      'screen',
      '/api/device-screen/device/{id}',
      'DeviceScreenDeviceDetail',
      (g) => g.isDeviceScreenDeviceByIdData,
    ),
  readings: (id: number, from: string, to: string, signal?: AbortSignal) =>
    withGuard(
      http.get<never, DeviceScreenReadings>(
        `/api/device-screen/readings?${new URLSearchParams({ sensorId: String(id), from, to })}`,
        withSignal(signal),
      ),
      'screen',
      '/api/device-screen/readings',
      'DeviceScreenReadings',
      (g) => g.isDeviceScreenReadingsData,
    ),
  month: (id: number, year: number, month: number, signal?: AbortSignal) =>
    withGuard(
      http.get<never, DeviceScreenMonthlyStatRow[]>(
        `/api/device-screen/monthly-statistics?sensorId=${id}&year=${year}&month=${month}`,
        withSignal(signal),
      ),
      'screen',
      '/api/device-screen/monthly-statistics',
      'DeviceScreenMonthlyStatRow[]',
      (g) => g.isDeviceScreenMonthlyStatisticsData,
    ),
}
