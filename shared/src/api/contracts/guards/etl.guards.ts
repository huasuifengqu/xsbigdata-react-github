// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（etl 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'

type Schemas = components['schemas']

/** EtlSyncStateRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type EtlSyncStateRow = Narrowed<Schemas['EtlSyncStateRow']>

/** PagedResultOfQualityDetailRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfQualityDetailRow = Narrowed<Schemas['PagedResultOfQualityDetailRow']>

/** PagedResultOfQuarantineRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfQuarantineRow = Narrowed<Schemas['PagedResultOfQuarantineRow']>

/** PagedResultOfSyncRunRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfSyncRunRow = Narrowed<Schemas['PagedResultOfSyncRunRow']>

/** QualityDetailRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type QualityDetailRow = Narrowed<Schemas['QualityDetailRow']>

/** QualitySummaryRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type QualitySummaryRow = Narrowed<Schemas['QualitySummaryRow']>

/** QuarantineRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type QuarantineRow = Narrowed<Schemas['QuarantineRow']>

/** QuarantineSummaryRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type QuarantineSummaryRow = Narrowed<Schemas['QuarantineSummaryRow']>

/** RunsSummaryRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type RunsSummaryRow = Narrowed<Schemas['RunsSummaryRow']>

/** SyncRunRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SyncRunRow = Narrowed<Schemas['SyncRunRow']>

export function isEtlSyncStateRow(v: unknown): v is Narrowed<Schemas['EtlSyncStateRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.jobKey === 'string' &&
    typeof o.lastId === 'number' &&
    (o.lastRunAt === null || typeof o.lastRunAt === 'string') &&
    (o.lastDuration === null || typeof o.lastDuration === 'string') &&
    typeof o.totalRows === 'number' &&
    (o.note === null || typeof o.note === 'string') &&
    (o.lastSuccessAt === null || typeof o.lastSuccessAt === 'string') &&
    (o.lastError === null || typeof o.lastError === 'string') &&
    typeof o.consecutiveFailures === 'number' &&
    (o.lastSourceMaxId === null || typeof o.lastSourceMaxId === 'number') &&
    (o.lagSince === null || typeof o.lagSince === 'string')
  )
}

export function isPagedResultOfQualityDetailRow(v: unknown): v is Narrowed<Schemas['PagedResultOfQualityDetailRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isQualityDetailRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfQuarantineRow(v: unknown): v is Narrowed<Schemas['PagedResultOfQuarantineRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isQuarantineRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfSyncRunRow(v: unknown): v is Narrowed<Schemas['PagedResultOfSyncRunRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isSyncRunRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isQualityDetailRow(v: unknown): v is Narrowed<Schemas['QualityDetailRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.subject === 'string' &&
    (o.metric === null || typeof o.metric === 'string') &&
    (o.at === null || typeof o.at === 'string') &&
    (o.detail === null || typeof o.detail === 'string')
  )
}

export function isQualitySummaryRow(v: unknown): v is Narrowed<Schemas['QualitySummaryRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.metric === 'string' &&
    typeof o.count === 'number'
  )
}

export function isQuarantineRow(v: unknown): v is Narrowed<Schemas['QuarantineRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.legacyTable === 'string' &&
    typeof o.legacyId === 'number' &&
    (o.deviceId === null || typeof o.deviceId === 'number') &&
    (o.deviceCode === null || typeof o.deviceCode === 'string') &&
    (o.reportTime === null || typeof o.reportTime === 'string') &&
    (o.reportValue === null || typeof o.reportValue === 'string') &&
    typeof o.reason === 'string' &&
    typeof o.batchAt === 'string' &&
    typeof o.status === 'string' &&
    (o.claimedBy === null || typeof o.claimedBy === 'string') &&
    (o.claimedAt === null || typeof o.claimedAt === 'string') &&
    (o.handledAt === null || typeof o.handledAt === 'string') &&
    (o.handleNote === null || typeof o.handleNote === 'string')
  )
}

export function isQuarantineSummaryRow(v: unknown): v is Narrowed<Schemas['QuarantineSummaryRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.reason === 'string' &&
    typeof o.status === 'string' &&
    typeof o.count === 'number'
  )
}

export function isRunsSummaryRow(v: unknown): v is Narrowed<Schemas['RunsSummaryRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.jobKey === 'string' &&
    typeof o.totalRuns === 'number' &&
    typeof o.successRuns === 'number' &&
    typeof o.failedRuns === 'number' &&
    typeof o.runningRuns === 'number' &&
    (o.avgDuration === null || typeof o.avgDuration === 'string') &&
    typeof o.insertedRows === 'number' &&
    typeof o.quarantinedRows === 'number'
  )
}

export function isSyncRunRow(v: unknown): v is Narrowed<Schemas['SyncRunRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.jobKey === 'string' &&
    typeof o.startedAt === 'string' &&
    (o.finishedAt === null || typeof o.finishedAt === 'string') &&
    typeof o.status === 'string' &&
    (o.sourceMaxIdBefore === null || typeof o.sourceMaxIdBefore === 'number') &&
    (o.sourceMaxIdAfter === null || typeof o.sourceMaxIdAfter === 'number') &&
    (o.watermarkBefore === null || typeof o.watermarkBefore === 'number') &&
    (o.watermarkAfter === null || typeof o.watermarkAfter === 'number') &&
    (o.readRows === null || typeof o.readRows === 'number') &&
    (o.insertedRows === null || typeof o.insertedRows === 'number') &&
    (o.skippedRows === null || typeof o.skippedRows === 'number') &&
    (o.quarantinedRows === null || typeof o.quarantinedRows === 'number') &&
    (o.error === null || typeof o.error === 'string')
  )
}

// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----
// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行

/** GET /api/data-quality/detail 的 data 载荷守卫 */
export function isDataQualityDetailData(v: unknown): v is PagedResultOfQualityDetailRow {
  return isPagedResultOfQualityDetailRow(v)
}

/** GET /api/data-quality/summary 的 data 载荷守卫 */
export function isDataQualitySummaryData(v: unknown): v is QualitySummaryRow[] {
  return (Array.isArray(v) && v.every(isQualitySummaryRow))
}

/** GET /api/etl-governance/runs-summary 的 data 载荷守卫 */
export function isEtlGovernanceRunsSummaryData(v: unknown): v is RunsSummaryRow[] {
  return (Array.isArray(v) && v.every(isRunsSummaryRow))
}

/** GET /api/etl-governance/sync-runs 的 data 载荷守卫 */
export function isEtlGovernanceSyncRunsData(v: unknown): v is PagedResultOfSyncRunRow {
  return isPagedResultOfSyncRunRow(v)
}

/** GET /api/etl-governance/sync-states 的 data 载荷守卫 */
export function isEtlGovernanceSyncStatesData(v: unknown): v is EtlSyncStateRow[] {
  return (Array.isArray(v) && v.every(isEtlSyncStateRow))
}

/** GET /api/quarantine 的 data 载荷守卫 */
export function isQuarantineData(v: unknown): v is PagedResultOfQuarantineRow {
  return isPagedResultOfQuarantineRow(v)
}

/** GET /api/quarantine/summary 的 data 载荷守卫 */
export function isQuarantineSummaryData(v: unknown): v is QuarantineSummaryRow[] {
  return (Array.isArray(v) && v.every(isQuarantineSummaryRow))
}
