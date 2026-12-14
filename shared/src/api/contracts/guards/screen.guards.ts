// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（screen 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'

type Schemas = components['schemas']

/** ControlDeviceRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ControlDeviceRow = Narrowed<Schemas['ControlDeviceRow']>

/** DeviceScreenClassCount（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceScreenClassCount = Narrowed<Schemas['DeviceScreenClassCount']>

/** DeviceScreenDeviceDetail（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceScreenDeviceDetail = Narrowed<Schemas['DeviceScreenDeviceDetail']>

/** DeviceScreenDeviceRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceScreenDeviceRow = Narrowed<Schemas['DeviceScreenDeviceRow']>

/** DeviceScreenFreshnessStatus（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceScreenFreshnessStatus = Narrowed<Schemas['DeviceScreenFreshnessStatus']>

/** DeviceScreenMonthlyStatRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceScreenMonthlyStatRow = Narrowed<Schemas['DeviceScreenMonthlyStatRow']>

/** DeviceScreenOverview（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceScreenOverview = Narrowed<Schemas['DeviceScreenOverview']>

/** DeviceScreenReadings（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceScreenReadings = Narrowed<Schemas['DeviceScreenReadings']>

/** DeviceStatusRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DeviceStatusRow = Narrowed<Schemas['DeviceStatusRow']>

/** FarmlandConfigSaveResult（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type FarmlandConfigSaveResult = Narrowed<Schemas['FarmlandConfigSaveResult']>

/** FarmlandConfigView（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type FarmlandConfigView = Narrowed<Schemas['FarmlandConfigView']>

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

/** ReadingPoint（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ReadingPoint = Narrowed<Schemas['ReadingPoint']>

/** SensorHistoryRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SensorHistoryRow = Narrowed<Schemas['SensorHistoryRow']>

/** SensorPointRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SensorPointRow = Narrowed<Schemas['SensorPointRow']>

/** SensorStatRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SensorStatRow = Narrowed<Schemas['SensorStatRow']>

/** StatisticsAnnualTrendRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsAnnualTrendRow = Narrowed<Schemas['StatisticsAnnualTrendRow']>

/** StatisticsAreaRegion（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsAreaRegion = Narrowed<Schemas['StatisticsAreaRegion']>

/** StatisticsEntitiesDistribution（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsEntitiesDistribution = Narrowed<Schemas['StatisticsEntitiesDistribution']>

/** StatisticsEntityCountRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsEntityCountRow = Narrowed<Schemas['StatisticsEntityCountRow']>

/** StatisticsGeographyIndustryCountRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsGeographyIndustryCountRow = Narrowed<Schemas['StatisticsGeographyIndustryCountRow']>

/** StatisticsIndustryAreaRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsIndustryAreaRow = Narrowed<Schemas['StatisticsIndustryAreaRow']>

/** StatisticsIndustryCountRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsIndustryCountRow = Narrowed<Schemas['StatisticsIndustryCountRow']>

/** StatisticsLandProportionRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsLandProportionRow = Narrowed<Schemas['StatisticsLandProportionRow']>

/** StatisticsLatestYear（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsLatestYear = Narrowed<Schemas['StatisticsLatestYear']>

/** StatisticsLatestYearItemRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsLatestYearItemRow = Narrowed<Schemas['StatisticsLatestYearItemRow']>

/** StatisticsOutputRankingRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsOutputRankingRow = Narrowed<Schemas['StatisticsOutputRankingRow']>

/** StatisticsScreenOverview（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsScreenOverview = Narrowed<Schemas['StatisticsScreenOverview']>

/** StatisticsYieldRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type StatisticsYieldRow = Narrowed<Schemas['StatisticsYieldRow']>

/** ValveCommandHistoryRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ValveCommandHistoryRow = Narrowed<Schemas['ValveCommandHistoryRow']>

/** ValveCommandResult（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ValveCommandResult = Narrowed<Schemas['ValveCommandResult']>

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

export function isDeviceScreenClassCount(v: unknown): v is Narrowed<Schemas['DeviceScreenClassCount']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (o.name === null || typeof o.name === 'string') &&
    typeof o.count === 'number'
  )
}

export function isDeviceScreenDeviceDetail(v: unknown): v is Narrowed<Schemas['DeviceScreenDeviceDetail']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.code === 'string' &&
    typeof o.name === 'string' &&
    (o.className === null || typeof o.className === 'string') &&
    (o.unit === null || typeof o.unit === 'string') &&
    (o.upLimit === null || typeof o.upLimit === 'number') &&
    (o.downLimit === null || typeof o.downLimit === 'number') &&
    typeof o.onlineState === 'number' &&
    typeof o.enabled === 'boolean' &&
    (o.plotName === null || typeof o.plotName === 'string') &&
    (o.baseName === null || typeof o.baseName === 'string') &&
    (o.lng === null || typeof o.lng === 'number') &&
    (o.lat === null || typeof o.lat === 'number') &&
    typeof o.total === 'number' &&
    typeof o.sampled === 'boolean' &&
    (Array.isArray(o.points) && o.points.every(isReadingPoint))
  )
}

export function isDeviceScreenDeviceRow(v: unknown): v is Narrowed<Schemas['DeviceScreenDeviceRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.code === 'string' &&
    typeof o.name === 'string' &&
    (o.className === null || typeof o.className === 'string') &&
    (o.unit === null || typeof o.unit === 'string') &&
    typeof o.onlineState === 'number' &&
    typeof o.enabled === 'boolean' &&
    (o.plotName === null || typeof o.plotName === 'string') &&
    (o.baseName === null || typeof o.baseName === 'string') &&
    (o.lng === null || typeof o.lng === 'number') &&
    (o.lat === null || typeof o.lat === 'number') &&
    typeof o.latestValue === 'number' &&
    typeof o.latestTime === 'string'
  )
}

export function isDeviceScreenFreshnessStatus(v: unknown): v is Narrowed<Schemas['DeviceScreenFreshnessStatus']> {
  return v === "Fresh" || v === "Stale" || v === "NoRecentData" || v === "NeverReported" || v === "NoDevice"
}

export function isDeviceScreenMonthlyStatRow(v: unknown): v is Narrowed<Schemas['DeviceScreenMonthlyStatRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.sensorId === 'number' &&
    (o.name === null || typeof o.name === 'string') &&
    (o.code === null || typeof o.code === 'string') &&
    (o.unit === null || typeof o.unit === 'string') &&
    typeof o.avg === 'number' &&
    typeof o.max === 'number' &&
    typeof o.min === 'number' &&
    typeof o.samples === 'number'
  )
}

export function isDeviceScreenOverview(v: unknown): v is Narrowed<Schemas['DeviceScreenOverview']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.total === 'number' &&
    typeof o.online === 'number' &&
    typeof o.offline === 'number' &&
    typeof o.alarm === 'number' &&
    typeof o.disabled === 'number' &&
    typeof o.noCoordinate === 'number' &&
    (o.latestDataTime === null || typeof o.latestDataTime === 'string') &&
    (o.syncHint === null || typeof o.syncHint === 'string') &&
    isDeviceScreenFreshnessStatus(o.freshnessStatus) &&
    (Array.isArray(o.byClass) && o.byClass.every(isDeviceScreenClassCount))
  )
}

export function isDeviceScreenReadings(v: unknown): v is Narrowed<Schemas['DeviceScreenReadings']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.total === 'number' &&
    typeof o.sampled === 'boolean' &&
    (Array.isArray(o.points) && o.points.every(isReadingPoint))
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

export function isFarmlandConfigView(v: unknown): v is Narrowed<Schemas['FarmlandConfigView']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (o.image === null || typeof o.image === 'string') &&
    (o.bounds === null || (Array.isArray(o.bounds) && o.bounds.every((x) => typeof x === 'number'))) &&
    (o.blocks === null || typeof o.blocks === 'string')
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

export function isReadingPoint(v: unknown): v is Narrowed<Schemas['ReadingPoint']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.time === 'string' &&
    typeof o.value === 'number'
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

export function isStatisticsAnnualTrendRow(v: unknown): v is Narrowed<Schemas['StatisticsAnnualTrendRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.year === 'number' &&
    typeof o.outputValue === 'number' &&
    typeof o.yield === 'number'
  )
}

export function isStatisticsAreaRegion(v: unknown): v is Narrowed<Schemas['StatisticsAreaRegion']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.geographyId === 'number' &&
    typeof o.name === 'string'
  )
}

export function isStatisticsEntitiesDistribution(v: unknown): v is Narrowed<Schemas['StatisticsEntitiesDistribution']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.byIndustry) && o.byIndustry.every(isStatisticsIndustryCountRow)) &&
    (Array.isArray(o.byGeography) && o.byGeography.every(isStatisticsGeographyIndustryCountRow))
  )
}

export function isStatisticsEntityCountRow(v: unknown): v is Narrowed<Schemas['StatisticsEntityCountRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.entityType === 'string' &&
    typeof o.count === 'number'
  )
}

export function isStatisticsGeographyIndustryCountRow(v: unknown): v is Narrowed<Schemas['StatisticsGeographyIndustryCountRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.geographyId === 'number' &&
    typeof o.name === 'string' &&
    typeof o.industry === 'string' &&
    typeof o.count === 'number'
  )
}

export function isStatisticsIndustryAreaRow(v: unknown): v is Narrowed<Schemas['StatisticsIndustryAreaRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.industry === 'string' &&
    typeof o.area === 'number'
  )
}

export function isStatisticsIndustryCountRow(v: unknown): v is Narrowed<Schemas['StatisticsIndustryCountRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.industry === 'string' &&
    typeof o.count === 'number'
  )
}

export function isStatisticsLandProportionRow(v: unknown): v is Narrowed<Schemas['StatisticsLandProportionRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.town === 'string' &&
    typeof o.area === 'number'
  )
}

export function isStatisticsLatestYear(v: unknown): v is Narrowed<Schemas['StatisticsLatestYear']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (o.year === null || typeof o.year === 'number') &&
    (Array.isArray(o.items) && o.items.every(isStatisticsLatestYearItemRow))
  )
}

export function isStatisticsLatestYearItemRow(v: unknown): v is Narrowed<Schemas['StatisticsLatestYearItemRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.industry === 'string' &&
    typeof o.area === 'number' &&
    typeof o.yield === 'number' &&
    typeof o.outputValue === 'number'
  )
}

export function isStatisticsOutputRankingRow(v: unknown): v is Narrowed<Schemas['StatisticsOutputRankingRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.industry === 'string' &&
    typeof o.outputValue === 'number' &&
    (o.year === null || typeof o.year === 'number')
  )
}

export function isStatisticsScreenOverview(v: unknown): v is Narrowed<Schemas['StatisticsScreenOverview']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.landProportions) && o.landProportions.every(isStatisticsLandProportionRow)) &&
    (Array.isArray(o.industryAreas) && o.industryAreas.every(isStatisticsIndustryAreaRow)) &&
    (Array.isArray(o.areaRegions) && o.areaRegions.every(isStatisticsAreaRegion)) &&
    (Array.isArray(o.outputRankings) && o.outputRankings.every(isStatisticsOutputRankingRow)) &&
    isStatisticsEntitiesDistribution(o.entitiesDistribution) &&
    (Array.isArray(o.entitiesStats) && o.entitiesStats.every(isStatisticsEntityCountRow))
  )
}

export function isStatisticsYieldRow(v: unknown): v is Narrowed<Schemas['StatisticsYieldRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.year === 'number' &&
    typeof o.yield === 'number' &&
    typeof o.unit === 'string'
  )
}

export function isValveCommandHistoryRow(v: unknown): v is Narrowed<Schemas['ValveCommandHistoryRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.actOrder === 'string' &&
    typeof o.state === 'string' &&
    typeof o.stateLabel === 'string' &&
    (o.executeResult === null || typeof o.executeResult === 'string') &&
    typeof o.createTime === 'string' &&
    (o.dispatchedAt === null || typeof o.dispatchedAt === 'string') &&
    (o.executedAt === null || typeof o.executedAt === 'string') &&
    (o.holdReason === null || typeof o.holdReason === 'string') &&
    (o.reconciledBy === null || typeof o.reconciledBy === 'number') &&
    (o.reconciledAt === null || typeof o.reconciledAt === 'string') &&
    (o.reconcileBasis === null || typeof o.reconcileBasis === 'string') &&
    (o.supersededBy === null || typeof o.supersededBy === 'number') &&
    (o.supersedeReason === null || typeof o.supersedeReason === 'string')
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
    (o.travelOperation === null || typeof o.travelOperation === 'string') &&
    typeof o.state === 'string' &&
    typeof o.stateLabel === 'string' &&
    (o.activeCommandId === null || typeof o.activeCommandId === 'number') &&
    (o.activeActOrder === null || typeof o.activeActOrder === 'string') &&
    (o.activeCreatedAt === null || typeof o.activeCreatedAt === 'string') &&
    (o.holdReason === null || typeof o.holdReason === 'string') &&
    typeof o.overdue === 'boolean'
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

/** GET /api/device-screen/device/{id} 的 data 载荷守卫 */
export function isDeviceScreenDeviceByIdData(v: unknown): v is DeviceScreenDeviceDetail {
  return isDeviceScreenDeviceDetail(v)
}

/** GET /api/device-screen/devices 的 data 载荷守卫 */
export function isDeviceScreenDevicesData(v: unknown): v is DeviceScreenDeviceRow[] {
  return (Array.isArray(v) && v.every(isDeviceScreenDeviceRow))
}

/** GET /api/device-screen/monthly-statistics 的 data 载荷守卫 */
export function isDeviceScreenMonthlyStatisticsData(v: unknown): v is DeviceScreenMonthlyStatRow[] {
  return (Array.isArray(v) && v.every(isDeviceScreenMonthlyStatRow))
}

/** GET /api/device-screen/overview 的 data 载荷守卫 */
export function isDeviceScreenOverviewData(v: unknown): v is DeviceScreenOverview {
  return isDeviceScreenOverview(v)
}

/** GET /api/device-screen/readings 的 data 载荷守卫 */
export function isDeviceScreenReadingsData(v: unknown): v is DeviceScreenReadings {
  return isDeviceScreenReadings(v)
}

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

/** GET /api/industry-screen/farmland-config 的 data 载荷守卫 */
export function isIndustryScreenFarmlandConfigData(v: unknown): v is FarmlandConfigView {
  return isFarmlandConfigView(v)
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

/** GET /api/industry-screen/valve/{deviceId}/commands 的 data 载荷守卫 */
export function isIndustryScreenValveByDeviceIdCommandsData(v: unknown): v is ValveCommandHistoryRow[] {
  return (Array.isArray(v) && v.every(isValveCommandHistoryRow))
}

/** GET /api/industry-screen/variety-occupation 的 data 载荷守卫 */
export function isIndustryScreenVarietyOccupationData(v: unknown): v is NameValueRow[] {
  return (Array.isArray(v) && v.every(isNameValueRow))
}

/** GET /api/power/alarms 的 data 载荷守卫 */
export function isPowerAlarmsData(v: unknown): v is PowerAlarmRow[] {
  return (Array.isArray(v) && v.every(isPowerAlarmRow))
}

/** GET /api/statistics/annual-trends 的 data 载荷守卫 */
export function isStatisticsAnnualTrendsData(v: unknown): v is StatisticsAnnualTrendRow[] {
  return (Array.isArray(v) && v.every(isStatisticsAnnualTrendRow))
}

/** GET /api/statistics/entities-distribution 的 data 载荷守卫 */
export function isStatisticsEntitiesDistributionData(v: unknown): v is StatisticsEntitiesDistribution {
  return isStatisticsEntitiesDistribution(v)
}

/** GET /api/statistics/entities-stats 的 data 载荷守卫 */
export function isStatisticsEntitiesStatsData(v: unknown): v is StatisticsEntityCountRow[] {
  return (Array.isArray(v) && v.every(isStatisticsEntityCountRow))
}

/** GET /api/statistics/industry-areas 的 data 载荷守卫 */
export function isStatisticsIndustryAreasData(v: unknown): v is StatisticsIndustryAreaRow[] {
  return (Array.isArray(v) && v.every(isStatisticsIndustryAreaRow))
}

/** GET /api/statistics/industry-yields 的 data 载荷守卫 */
export function isStatisticsIndustryYieldsData(v: unknown): v is StatisticsYieldRow[] {
  return (Array.isArray(v) && v.every(isStatisticsYieldRow))
}

/** GET /api/statistics/land-proportions 的 data 载荷守卫 */
export function isStatisticsLandProportionsData(v: unknown): v is StatisticsLandProportionRow[] {
  return (Array.isArray(v) && v.every(isStatisticsLandProportionRow))
}

/** GET /api/statistics/latest-year 的 data 载荷守卫 */
export function isStatisticsLatestYearData(v: unknown): v is StatisticsLatestYear {
  return isStatisticsLatestYear(v)
}

/** GET /api/statistics/output-rankings 的 data 载荷守卫 */
export function isStatisticsOutputRankingsData(v: unknown): v is StatisticsOutputRankingRow[] {
  return (Array.isArray(v) && v.every(isStatisticsOutputRankingRow))
}

/** GET /api/statistics/screen-overview 的 data 载荷守卫 */
export function isStatisticsScreenOverviewData(v: unknown): v is StatisticsScreenOverview {
  return isStatisticsScreenOverview(v)
}

/** GET /api/weather 的 data 载荷守卫 */
export function isWeatherData(v: unknown): v is WeatherRow {
  return isWeatherRow(v)
}
