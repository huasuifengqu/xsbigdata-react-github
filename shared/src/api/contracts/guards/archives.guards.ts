// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（archives 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'

type Schemas = components['schemas']

/** BaseItemRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type BaseItemRow = Narrowed<Schemas['BaseItemRow']>

/** BaseRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type BaseRow = Narrowed<Schemas['BaseRow']>

/** PagedResultOfBaseRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfBaseRow = Narrowed<Schemas['PagedResultOfBaseRow']>

/** PagedResultOfPlotRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfPlotRow = Narrowed<Schemas['PagedResultOfPlotRow']>

/** PlotItemRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PlotItemRow = Narrowed<Schemas['PlotItemRow']>

/** PlotRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PlotRow = Narrowed<Schemas['PlotRow']>

export function isBaseItemRow(v: unknown): v is Narrowed<Schemas['BaseItemRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string'
  )
}

export function isBaseRow(v: unknown): v is Narrowed<Schemas['BaseRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    (o.address === null || typeof o.address === 'string') &&
    (o.contact === null || typeof o.contact === 'string') &&
    (o.phone === null || typeof o.phone === 'string') &&
    (o.briefIntro === null || typeof o.briefIntro === 'string') &&
    typeof o.state === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    (o.memo === null || typeof o.memo === 'string') &&
    typeof o.createTime === 'string' &&
    typeof o.plotCount === 'number' &&
    (o.industry === null || typeof o.industry === 'string')
  )
}

export function isPagedResultOfBaseRow(v: unknown): v is Narrowed<Schemas['PagedResultOfBaseRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isBaseRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfPlotRow(v: unknown): v is Narrowed<Schemas['PagedResultOfPlotRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isPlotRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPlotItemRow(v: unknown): v is Narrowed<Schemas['PlotItemRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    typeof o.baseId === 'number'
  )
}

export function isPlotRow(v: unknown): v is Narrowed<Schemas['PlotRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.baseId === 'number' &&
    typeof o.baseName === 'string' &&
    typeof o.name === 'string' &&
    (o.usage === null || typeof o.usage === 'string') &&
    (o.acreage === null || typeof o.acreage === 'number') &&
    (o.centerLng === null || typeof o.centerLng === 'number') &&
    (o.centerLat === null || typeof o.centerLat === 'number') &&
    typeof o.isMonitor === 'boolean' &&
    typeof o.state === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    (o.memo === null || typeof o.memo === 'string') &&
    typeof o.createTime === 'string'
  )
}

// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----
// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行

/** GET /api/bases 的 data 载荷守卫 */
export function isBasesData(v: unknown): v is PagedResultOfBaseRow {
  return isPagedResultOfBaseRow(v)
}

/** GET /api/bases/items 的 data 载荷守卫 */
export function isBasesItemsData(v: unknown): v is BaseItemRow[] {
  return (Array.isArray(v) && v.every(isBaseItemRow))
}

/** GET /api/plots 的 data 载荷守卫 */
export function isPlotsData(v: unknown): v is PagedResultOfPlotRow {
  return isPagedResultOfPlotRow(v)
}

/** GET /api/plots/items 的 data 载荷守卫 */
export function isPlotsItemsData(v: unknown): v is PlotItemRow[] {
  return (Array.isArray(v) && v.every(isPlotItemRow))
}
