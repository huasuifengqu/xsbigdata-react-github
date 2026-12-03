// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（devices 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'

type Schemas = components['schemas']

/** AlertEventRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type AlertEventRow = Narrowed<Schemas['AlertEventRow']>

/** AlertNotifyState（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type AlertNotifyState = Narrowed<Schemas['AlertNotifyState']>

/** AlertTargetType（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type AlertTargetType = Narrowed<Schemas['AlertTargetType']>

/** AlertType（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type AlertType = Narrowed<Schemas['AlertType']>

/** CameraRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type CameraRow = Narrowed<Schemas['CameraRow']>

/** ClassRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ClassRow = Narrowed<Schemas['ClassRow']>

/** CommItemRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type CommItemRow = Narrowed<Schemas['CommItemRow']>

/** CommRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type CommRow = Narrowed<Schemas['CommRow']>

/** ControllerRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ControllerRow = Narrowed<Schemas['ControllerRow']>

/** DeviceCategory（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceCategory = Narrowed<Schemas['DeviceCategory']>

/** DeviceClassItemRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceClassItemRow = Narrowed<Schemas['DeviceClassItemRow']>

/** DeviceInfoCollectArea（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceInfoCollectArea = Narrowed<Schemas['DeviceInfoCollectArea']>

/** DeviceInfoCollectPoint（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceInfoCollectPoint = Narrowed<Schemas['DeviceInfoCollectPoint']>

/** DeviceInfoConfig（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceInfoConfig = Narrowed<Schemas['DeviceInfoConfig']>

/** DeviceInfoConfigSaveResult（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceInfoConfigSaveResult = Narrowed<Schemas['DeviceInfoConfigSaveResult']>

/** DeviceInfoOnlineCount（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceInfoOnlineCount = Narrowed<Schemas['DeviceInfoOnlineCount']>

/** DeviceInfoStatusCount（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceInfoStatusCount = Narrowed<Schemas['DeviceInfoStatusCount']>

/** DeviceModelItemRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceModelItemRow = Narrowed<Schemas['DeviceModelItemRow']>

/** DeviceOnlineState（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceOnlineState = Narrowed<Schemas['DeviceOnlineState']>

/** DvrItemRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DvrItemRow = Narrowed<Schemas['DvrItemRow']>

/** DvrRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DvrRow = Narrowed<Schemas['DvrRow']>

/** JsonElement（XsBigData.Api.json components.schemas）的视图类型：任意 JSON 透传 */
export type JsonElement = unknown

/** MachineryConfig（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MachineryConfig = Narrowed<Schemas['MachineryConfig']>

/** MachineryViewUrl（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MachineryViewUrl = Narrowed<Schemas['MachineryViewUrl']>

/** ModelRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ModelRow = Narrowed<Schemas['ModelRow']>

/** PagedResultOfAlertEventRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfAlertEventRow = Narrowed<Schemas['PagedResultOfAlertEventRow']>

/** PagedResultOfCameraRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfCameraRow = Narrowed<Schemas['PagedResultOfCameraRow']>

/** PagedResultOfCommRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfCommRow = Narrowed<Schemas['PagedResultOfCommRow']>

/** PagedResultOfControllerRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfControllerRow = Narrowed<Schemas['PagedResultOfControllerRow']>

/** PagedResultOfDvrRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfDvrRow = Narrowed<Schemas['PagedResultOfDvrRow']>

/** PagedResultOfModelRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfModelRow = Narrowed<Schemas['PagedResultOfModelRow']>

/** PagedResultOfReadingRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfReadingRow = Narrowed<Schemas['PagedResultOfReadingRow']>

/** PagedResultOfSensorRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfSensorRow = Narrowed<Schemas['PagedResultOfSensorRow']>

/** ReadingRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ReadingRow = Narrowed<Schemas['ReadingRow']>

/** SensorRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SensorRow = Narrowed<Schemas['SensorRow']>

export function isAlertEventRow(v: unknown): v is Narrowed<Schemas['AlertEventRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    isAlertTargetType(o.targetType) &&
    typeof o.targetId === 'number' &&
    typeof o.targetName === 'string' &&
    isAlertType(o.alertType) &&
    (o.value === null || typeof o.value === 'number') &&
    (o.threshold === null || typeof o.threshold === 'number') &&
    (o.content === null || typeof o.content === 'string') &&
    isAlertNotifyState(o.notifyState) &&
    (o.notifyError === null || typeof o.notifyError === 'string') &&
    (o.notifiedAt === null || typeof o.notifiedAt === 'string') &&
    typeof o.isRead === 'boolean' &&
    (o.readAt === null || typeof o.readAt === 'string') &&
    (o.resolvedAt === null || typeof o.resolvedAt === 'string') &&
    typeof o.occurredAt === 'string' &&
    (o.baseId === undefined || typeof o.baseId === 'number')
  )
}

export function isAlertNotifyState(v: unknown): v is Narrowed<Schemas['AlertNotifyState']> {
  return v === "Pending" || v === "Sent" || v === "Failed" || v === "Skipped"
}

export function isAlertTargetType(v: unknown): v is Narrowed<Schemas['AlertTargetType']> {
  return v === "Sensor" || v === "Controller" || v === "Camera" || v === "AgriMachine" || v === "Sync"
}

export function isAlertType(v: unknown): v is Narrowed<Schemas['AlertType']> {
  return v === "OverUpper" || v === "BelowLower" || v === "Offline" || v === "Fault"
}

export function isCameraRow(v: unknown): v is Narrowed<Schemas['CameraRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    typeof o.modelId === 'number' &&
    typeof o.modelName === 'string' &&
    (o.dvrId === null || typeof o.dvrId === 'number') &&
    (o.dvrName === null || typeof o.dvrName === 'string') &&
    (o.channelNo === null || typeof o.channelNo === 'number') &&
    (o.videoUrl === null || typeof o.videoUrl === 'string') &&
    (o.plotId === null || typeof o.plotId === 'number') &&
    (o.plotName === null || typeof o.plotName === 'string') &&
    (o.baseName === null || typeof o.baseName === 'string') &&
    (o.deviceNumber === null || typeof o.deviceNumber === 'string') &&
    typeof o.state === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    (o.memo === null || typeof o.memo === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isClassRow(v: unknown): v is Narrowed<Schemas['ClassRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    (o.parentId === null || typeof o.parentId === 'number') &&
    (o.parentName === null || typeof o.parentName === 'string') &&
    (o.dataUnit === null || typeof o.dataUnit === 'string') &&
    typeof o.state === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    (o.memo === null || typeof o.memo === 'string')
  )
}

export function isCommItemRow(v: unknown): v is Narrowed<Schemas['CommItemRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    typeof o.baseId === 'number'
  )
}

export function isCommRow(v: unknown): v is Narrowed<Schemas['CommRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.code === 'string' &&
    typeof o.name === 'string' &&
    typeof o.modelId === 'number' &&
    typeof o.modelName === 'string' &&
    (o.serialNumber === null || typeof o.serialNumber === 'string') &&
    (o.codeAddress === null || typeof o.codeAddress === 'string') &&
    (o.interval === null || typeof o.interval === 'number') &&
    typeof o.baseId === 'number' &&
    typeof o.baseName === 'string' &&
    (o.commState === null || typeof o.commState === 'number') &&
    typeof o.state === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    (o.memo === null || typeof o.memo === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isControllerRow(v: unknown): v is Narrowed<Schemas['ControllerRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.code === 'string' &&
    typeof o.name === 'string' &&
    typeof o.modelId === 'number' &&
    typeof o.modelName === 'string' &&
    (o.commDeviceId === null || typeof o.commDeviceId === 'number') &&
    (o.commDeviceName === null || typeof o.commDeviceName === 'string') &&
    (o.portNum === null || typeof o.portNum === 'number') &&
    (o.travelOperation === null || typeof o.travelOperation === 'string') &&
    (o.travelTime === null || typeof o.travelTime === 'number') &&
    (o.traveCode === null || typeof o.traveCode === 'string') &&
    (o.plotId === null || typeof o.plotId === 'number') &&
    (o.plotName === null || typeof o.plotName === 'string') &&
    (o.baseName === null || typeof o.baseName === 'string') &&
    typeof o.onOff === 'boolean' &&
    isDeviceOnlineState(o.onlineState) &&
    typeof o.state === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    (o.memo === null || typeof o.memo === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isDeviceCategory(v: unknown): v is Narrowed<Schemas['DeviceCategory']> {
  return v === "Sensor" || v === "Controller" || v === "Comm" || v === "Dvr" || v === "Camera"
}

export function isDeviceClassItemRow(v: unknown): v is Narrowed<Schemas['DeviceClassItemRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    (o.dataUnit === null || typeof o.dataUnit === 'string')
  )
}

export function isDeviceInfoCollectArea(v: unknown): v is Narrowed<Schemas['DeviceInfoCollectArea']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.title === 'string' &&
    (Array.isArray(o.data) && o.data.every(isDeviceInfoCollectPoint))
  )
}

export function isDeviceInfoCollectPoint(v: unknown): v is Narrowed<Schemas['DeviceInfoCollectPoint']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.deviceId === 'string' &&
    typeof o.name === 'string' &&
    typeof o.lon === 'number' &&
    typeof o.lat === 'number'
  )
}

export function isDeviceInfoConfig(v: unknown): v is Narrowed<Schemas['DeviceInfoConfig']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (o.baseUrl === null || typeof o.baseUrl === 'string') &&
    (o.username === null || typeof o.username === 'string') &&
    typeof o.hasPassword === 'boolean'
  )
}

export function isDeviceInfoOnlineCount(v: unknown): v is Narrowed<Schemas['DeviceInfoOnlineCount']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.online === 'number' &&
    typeof o.offline === 'number'
  )
}

export function isDeviceInfoStatusCount(v: unknown): v is Narrowed<Schemas['DeviceInfoStatusCount']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    isDeviceInfoOnlineCount(o.sensing) &&
    isDeviceInfoOnlineCount(o.ctrl)
  )
}

export function isDeviceModelItemRow(v: unknown): v is Narrowed<Schemas['DeviceModelItemRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string'
  )
}

export function isDeviceOnlineState(v: unknown): v is Narrowed<Schemas['DeviceOnlineState']> {
  return v === "Online" || v === "Alarm" || v === "Offline"
}

export function isDvrItemRow(v: unknown): v is Narrowed<Schemas['DvrItemRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    typeof o.baseId === 'number'
  )
}

export function isDvrRow(v: unknown): v is Narrowed<Schemas['DvrRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    typeof o.modelId === 'number' &&
    (o.modelName === null || typeof o.modelName === 'string') &&
    (o.domainIp === null || typeof o.domainIp === 'string') &&
    (o.signalType === null || typeof o.signalType === 'string') &&
    (o.username === null || typeof o.username === 'string') &&
    (o.channelCount === null || typeof o.channelCount === 'number') &&
    (o.httpPort === null || typeof o.httpPort === 'number') &&
    (o.httpsPort === null || typeof o.httpsPort === 'number') &&
    (o.rtspPort === null || typeof o.rtspPort === 'number') &&
    (o.serverPort === null || typeof o.serverPort === 'number') &&
    (o.platType === null || typeof o.platType === 'string') &&
    (o.initChannelNo === null || typeof o.initChannelNo === 'number') &&
    typeof o.baseId === 'number' &&
    (o.baseName === null || typeof o.baseName === 'string') &&
    typeof o.hasCredential === 'boolean' &&
    typeof o.state === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    (o.memo === null || typeof o.memo === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isJsonElement(_v: unknown): _v is unknown {
  return true
}

export function isMachineryConfig(v: unknown): v is Narrowed<Schemas['MachineryConfig']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (o.baseUrl === null || typeof o.baseUrl === 'string') &&
    (o.username === null || typeof o.username === 'string') &&
    typeof o.hasPassword === 'boolean'
  )
}

export function isMachineryViewUrl(v: unknown): v is Narrowed<Schemas['MachineryViewUrl']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.url === 'string' &&
    typeof o.expiresAt === 'number'
  )
}

export function isModelRow(v: unknown): v is Narrowed<Schemas['ModelRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    isDeviceCategory(o.category) &&
    (o.classId === null || typeof o.classId === 'number') &&
    (o.className === null || typeof o.className === 'string') &&
    (o.signalType === null || typeof o.signalType === 'string') &&
    (o.formula === null || typeof o.formula === 'string') &&
    (o.rangeMax === null || typeof o.rangeMax === 'number') &&
    (o.rangeMin === null || typeof o.rangeMin === 'number') &&
    (o.paramValue === null || typeof o.paramValue === 'number') &&
    (o.dataUnit === null || typeof o.dataUnit === 'string') &&
    (o.supplier === null || typeof o.supplier === 'string') &&
    typeof o.state === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    (o.memo === null || typeof o.memo === 'string')
  )
}

export function isPagedResultOfAlertEventRow(v: unknown): v is Narrowed<Schemas['PagedResultOfAlertEventRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isAlertEventRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfCameraRow(v: unknown): v is Narrowed<Schemas['PagedResultOfCameraRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isCameraRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfCommRow(v: unknown): v is Narrowed<Schemas['PagedResultOfCommRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isCommRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfControllerRow(v: unknown): v is Narrowed<Schemas['PagedResultOfControllerRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isControllerRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfDvrRow(v: unknown): v is Narrowed<Schemas['PagedResultOfDvrRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isDvrRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfModelRow(v: unknown): v is Narrowed<Schemas['PagedResultOfModelRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isModelRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfReadingRow(v: unknown): v is Narrowed<Schemas['PagedResultOfReadingRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isReadingRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfSensorRow(v: unknown): v is Narrowed<Schemas['PagedResultOfSensorRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isSensorRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isReadingRow(v: unknown): v is Narrowed<Schemas['ReadingRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.sensorId === 'number' &&
    typeof o.value === 'number' &&
    typeof o.recordedAt === 'string'
  )
}

export function isSensorRow(v: unknown): v is Narrowed<Schemas['SensorRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.code === 'string' &&
    typeof o.name === 'string' &&
    typeof o.modelId === 'number' &&
    typeof o.modelName === 'string' &&
    (o.commDeviceId === null || typeof o.commDeviceId === 'number') &&
    (o.commDeviceName === null || typeof o.commDeviceName === 'string') &&
    (o.portNum === null || typeof o.portNum === 'number') &&
    (o.correctValue === null || typeof o.correctValue === 'number') &&
    (o.plotId === null || typeof o.plotId === 'number') &&
    (o.plotName === null || typeof o.plotName === 'string') &&
    (o.baseName === null || typeof o.baseName === 'string') &&
    (o.upLimit === null || typeof o.upLimit === 'number') &&
    (o.downLimit === null || typeof o.downLimit === 'number') &&
    (o.dataUnit === null || typeof o.dataUnit === 'string') &&
    (o.rangeMin === null || typeof o.rangeMin === 'number') &&
    (o.rangeMax === null || typeof o.rangeMax === 'number') &&
    typeof o.alertEnabled === 'boolean' &&
    isDeviceOnlineState(o.onlineState) &&
    typeof o.state === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    (o.memo === null || typeof o.memo === 'string') &&
    typeof o.createTime === 'string'
  )
}

// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----
// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行

/** GET /api/alert-events 的 data 载荷守卫 */
export function isAlertEventsData(v: unknown): v is PagedResultOfAlertEventRow {
  return isPagedResultOfAlertEventRow(v)
}

/** GET /api/alert-events/unread-count 的 data 载荷守卫 */
export function isAlertEventsUnreadCountData(v: unknown): v is number {
  return typeof v === 'number'
}

/** GET /api/cameras 的 data 载荷守卫 */
export function isCamerasData(v: unknown): v is PagedResultOfCameraRow {
  return isPagedResultOfCameraRow(v)
}

/** GET /api/comms 的 data 载荷守卫 */
export function isCommsData(v: unknown): v is PagedResultOfCommRow {
  return isPagedResultOfCommRow(v)
}

/** GET /api/comms/items 的 data 载荷守卫 */
export function isCommsItemsData(v: unknown): v is CommItemRow[] {
  return (Array.isArray(v) && v.every(isCommItemRow))
}

/** GET /api/controllers 的 data 载荷守卫 */
export function isControllersData(v: unknown): v is PagedResultOfControllerRow {
  return isPagedResultOfControllerRow(v)
}

/** GET /api/device-classes 的 data 载荷守卫 */
export function isDeviceClassesData(v: unknown): v is ClassRow[] {
  return (Array.isArray(v) && v.every(isClassRow))
}

/** GET /api/device-classes/items 的 data 载荷守卫 */
export function isDeviceClassesItemsData(v: unknown): v is DeviceClassItemRow[] {
  return (Array.isArray(v) && v.every(isDeviceClassItemRow))
}

/** GET /api/device-info/collect-points 的 data 载荷守卫 */
export function isDeviceInfoCollectPointsData(v: unknown): v is DeviceInfoCollectArea[] {
  return (Array.isArray(v) && v.every(isDeviceInfoCollectArea))
}

/** GET /api/device-info/config 的 data 载荷守卫 */
export function isDeviceInfoConfigData(v: unknown): v is DeviceInfoConfig {
  return isDeviceInfoConfig(v)
}

/** GET /api/device-info/history/{deviceId} 的 data 载荷守卫 */
export function isDeviceInfoHistoryByDeviceIdData(v: unknown): v is JsonElement {
  return isJsonElement(v)
}

/** GET /api/device-info/realtime/{deviceId} 的 data 载荷守卫 */
export function isDeviceInfoRealtimeByDeviceIdData(v: unknown): v is JsonElement {
  return isJsonElement(v)
}

/** GET /api/device-info/status/{deviceId} 的 data 载荷守卫 */
export function isDeviceInfoStatusByDeviceIdData(v: unknown): v is DeviceInfoStatusCount {
  return isDeviceInfoStatusCount(v)
}

/** GET /api/device-info/warnings/{deviceId} 的 data 载荷守卫 */
export function isDeviceInfoWarningsByDeviceIdData(v: unknown): v is JsonElement {
  return isJsonElement(v)
}

/** GET /api/device-models 的 data 载荷守卫 */
export function isDeviceModelsData(v: unknown): v is PagedResultOfModelRow {
  return isPagedResultOfModelRow(v)
}

/** GET /api/device-models/items 的 data 载荷守卫 */
export function isDeviceModelsItemsData(v: unknown): v is DeviceModelItemRow[] {
  return (Array.isArray(v) && v.every(isDeviceModelItemRow))
}

/** GET /api/dvrs 的 data 载荷守卫 */
export function isDvrsData(v: unknown): v is PagedResultOfDvrRow {
  return isPagedResultOfDvrRow(v)
}

/** GET /api/dvrs/items 的 data 载荷守卫 */
export function isDvrsItemsData(v: unknown): v is DvrItemRow[] {
  return (Array.isArray(v) && v.every(isDvrItemRow))
}

/** GET /api/machinery/config 的 data 载荷守卫 */
export function isMachineryConfigData(v: unknown): v is MachineryConfig {
  return isMachineryConfig(v)
}

/** GET /api/machinery/view-url 的 data 载荷守卫 */
export function isMachineryViewUrlData(v: unknown): v is MachineryViewUrl {
  return isMachineryViewUrl(v)
}

/** GET /api/sensor-readings 的 data 载荷守卫 */
export function isSensorReadingsData(v: unknown): v is PagedResultOfReadingRow {
  return isPagedResultOfReadingRow(v)
}

/** GET /api/sensors 的 data 载荷守卫 */
export function isSensorsData(v: unknown): v is PagedResultOfSensorRow {
  return isPagedResultOfSensorRow(v)
}
