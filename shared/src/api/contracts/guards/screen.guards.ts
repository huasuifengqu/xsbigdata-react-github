// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（screen 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'

type Schemas = components['schemas']

/** ControlDeviceRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ControlDeviceRow = Narrowed<Schemas['ControlDeviceRow']>

/** DeviceStatusRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceStatusRow = Narrowed<Schemas['DeviceStatusRow']>

/** MapNodeRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MapNodeRow = Narrowed<Schemas['MapNodeRow']>

/** MapPointRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MapPointRow = Narrowed<Schemas['MapPointRow']>

/** MonthCountRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MonthCountRow = Narrowed<Schemas['MonthCountRow']>

/** NameValueRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type NameValueRow = Narrowed<Schemas['NameValueRow']>

/** NodeSensorRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type NodeSensorRow = Narrowed<Schemas['NodeSensorRow']>

/** PowerAlarmRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PowerAlarmRow = Narrowed<Schemas['PowerAlarmRow']>

/** SensorHistoryRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SensorHistoryRow = Narrowed<Schemas['SensorHistoryRow']>

/** SensorPointRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SensorPointRow = Narrowed<Schemas['SensorPointRow']>

/** SensorStatRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SensorStatRow = Narrowed<Schemas['SensorStatRow']>

/** ValveRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ValveRow = Narrowed<Schemas['ValveRow']>

/** WeatherRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type WeatherRow = Narrowed<Schemas['WeatherRow']>

export function isControlDeviceRow(v: unknown): v is Narrowed<Schemas['ControlDeviceRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    (o.modelName === null || typeof o.modelName === 'string') &&
    (o.plotName === null || typeof o.plotName === 'string') &&
    typeof o.onOff === 'boolean'
  )
}

export function isDeviceStatusRow(v: unknown): v is Narrowed<Schemas['DeviceStatusRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.sensorOnline === 'number' &&
    typeof o.sensorOffline === 'number' &&
    typeof o.controllerOnline === 'number' &&
    typeof o.controllerOffline === 'number'
  )
}

export function isMapNodeRow(v: unknown): v is Narrowed<Schemas['MapNodeRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.name === 'string' &&
    typeof o.plotName === 'string' &&
    typeof o.nodeType === 'string' &&
    typeof o.lng === 'number' &&
    typeof o.lat === 'number' &&
    (Array.isArray(o.sensors) && o.sensors.every(isNodeSensorRow))
  )
}

export function isMapPointRow(v: unknown): v is Narrowed<Schemas['MapPointRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.category === 'string' &&
    typeof o.name === 'string' &&
    (o.className === null || typeof o.className === 'string') &&
    typeof o.lng === 'number' &&
    typeof o.lat === 'number' &&
    (o.online === null || typeof o.online === 'string') &&
    (o.value === null || typeof o.value === 'string') &&
    (o.onOff === undefined || (o.onOff === null || typeof o.onOff === 'boolean')) &&
    (o.deviceId === undefined || (o.deviceId === null || typeof o.deviceId === 'number')) &&
    (o.commDeviceId === undefined || (o.commDeviceId === null || typeof o.commDeviceId === 'number'))
  )
}

export function isMonthCountRow(v: unknown): v is Narrowed<Schemas['MonthCountRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.month === 'string' &&
    typeof o.count === 'number'
  )
}

export function isNameValueRow(v: unknown): v is Narrowed<Schemas['NameValueRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.name === 'string' &&
    typeof o.area === 'number'
  )
}

export function isNodeSensorRow(v: unknown): v is Narrowed<Schemas['NodeSensorRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    (o.className === null || typeof o.className === 'string') &&
    typeof o.online === 'string' &&
    (o.latest === null || typeof o.latest === 'number') &&
    (o.unit === null || typeof o.unit === 'string') &&
    (o.time === null || typeof o.time === 'string')
  )
}

export function isPowerAlarmRow(v: unknown): v is Narrowed<Schemas['PowerAlarmRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.stationName === 'string' &&
    typeof o.channelName === 'string' &&
    typeof o.deviceName === 'string' &&
    typeof o.logTime === 'string'
  )
}

export function isSensorHistoryRow(v: unknown): v is Narrowed<Schemas['SensorHistoryRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (o.unit === null || typeof o.unit === 'string') &&
    (Array.isArray(o.points) && o.points.every(isSensorPointRow))
  )
}

export function isSensorPointRow(v: unknown): v is Narrowed<Schemas['SensorPointRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.time === 'string' &&
    typeof o.value === 'number'
  )
}

export function isSensorStatRow(v: unknown): v is Narrowed<Schemas['SensorStatRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.name === 'string' &&
    (o.className === null || typeof o.className === 'string') &&
    (o.unit === null || typeof o.unit === 'string') &&
    (o.latest === null || typeof o.latest === 'number') &&
    (o.max === null || typeof o.max === 'number') &&
    (o.min === null || typeof o.min === 'number') &&
    (o.avg === null || typeof o.avg === 'number')
  )
}

export function isValveRow(v: unknown): v is Narrowed<Schemas['ValveRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    typeof o.onOff === 'boolean' &&
    typeof o.pending === 'boolean' &&
    (o.travelOperation === null || typeof o.travelOperation === 'string')
  )
}

export function isWeatherRow(v: unknown): v is Narrowed<Schemas['WeatherRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.city === 'string' &&
    typeof o.text === 'string' &&
    typeof o.temperature === 'number' &&
    typeof o.humidity === 'number' &&
    typeof o.wind === 'string'
  )
}

// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----
// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行

/** GET /api/industry-screen/alarm-monthly 的 data 载荷守卫 */
export function isIndustryScreenAlarmMonthlyData(v: unknown): v is MonthCountRow[] {
  return (Array.isArray(v) && v.every(isMonthCountRow))
}

/** GET /api/industry-screen/control-devices 的 data 载荷守卫 */
export function isIndustryScreenControlDevicesData(v: unknown): v is ControlDeviceRow[] {
  return (Array.isArray(v) && v.every(isControlDeviceRow))
}

/** GET /api/industry-screen/device-status 的 data 载荷守卫 */
export function isIndustryScreenDeviceStatusData(v: unknown): v is DeviceStatusRow {
  return isDeviceStatusRow(v)
}

/** GET /api/industry-screen/environment 的 data 载荷守卫 */
export function isIndustryScreenEnvironmentData(v: unknown): v is SensorStatRow[] {
  return (Array.isArray(v) && v.every(isSensorStatRow))
}

/** GET /api/industry-screen/map-nodes 的 data 载荷守卫 */
export function isIndustryScreenMapNodesData(v: unknown): v is MapNodeRow[] {
  return (Array.isArray(v) && v.every(isMapNodeRow))
}

/** GET /api/industry-screen/map-points 的 data 载荷守卫 */
export function isIndustryScreenMapPointsData(v: unknown): v is MapPointRow[] {
  return (Array.isArray(v) && v.every(isMapPointRow))
}

/** GET /api/industry-screen/sensor-history 的 data 载荷守卫 */
export function isIndustryScreenSensorHistoryData(v: unknown): v is SensorHistoryRow {
  return isSensorHistoryRow(v)
}

/** GET /api/industry-screen/soil-monthly 的 data 载荷守卫 */
export function isIndustryScreenSoilMonthlyData(v: unknown): v is SensorStatRow[] {
  return (Array.isArray(v) && v.every(isSensorStatRow))
}

/** GET /api/industry-screen/valve/{deviceId} 的 data 载荷守卫 */
export function isIndustryScreenValveByDeviceIdData(v: unknown): v is ValveRow {
  return isValveRow(v)
}

/** GET /api/industry-screen/variety-occupation 的 data 载荷守卫 */
export function isIndustryScreenVarietyOccupationData(v: unknown): v is NameValueRow[] {
  return (Array.isArray(v) && v.every(isNameValueRow))
}

/** GET /api/power/alarms 的 data 载荷守卫 */
export function isPowerAlarmsData(v: unknown): v is PowerAlarmRow[] {
  return (Array.isArray(v) && v.every(isPowerAlarmRow))
}

/** GET /api/weather 的 data 载荷守卫 */
export function isWeatherData(v: unknown): v is WeatherRow {
  return isWeatherRow(v)
}
