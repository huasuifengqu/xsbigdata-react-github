// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（archives 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'
import { isActor, isPlotCategory } from './common.guards'

type Schemas = components['schemas']

/** DocumentPage（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type DocumentPage = Narrowed<Schemas['DocumentPage']>

/** PlotDetail（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PlotDetail = Narrowed<Schemas['PlotDetail']>

/** PlotList（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PlotList = Narrowed<Schemas['PlotList']>

/** ReviewState（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ReviewState = Narrowed<Schemas['ReviewState']>

/** SaveReceipt（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SaveReceipt = Narrowed<Schemas['SaveReceipt']>

export function isDocumentPage(v: unknown): v is Narrowed<Schemas['DocumentPage']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.index === 'number' &&
    (o.label === null || typeof o.label === 'string') &&
    (Array.isArray(o.signers) && o.signers.every(isActor))
  )
}

export function isPlotDetail(v: unknown): v is Narrowed<Schemas['PlotDetail']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    typeof o.title === 'string' &&
    isPlotCategory(o.category) &&
    isReviewState(o.state) &&
    typeof o.revision === 'number' &&
    typeof o.createdAt === 'string' &&
    (Array.isArray(o.pages) && o.pages.every(isDocumentPage)) &&
    (Array.isArray(o.notes) && o.notes.every((x) => typeof x === 'string')) &&
    (typeof o.meta === 'object' && o.meta !== null && !Array.isArray(o.meta) && Object.values(o.meta).every((x) => (x === null || typeof x === 'string'))) &&
    (typeof o.ccRecipients === 'object' && o.ccRecipients !== null && !Array.isArray(o.ccRecipients) && Object.values(o.ccRecipients).every(isActor)) &&
    (Array.isArray(o.flagsByStep) && o.flagsByStep.every((x) => (Array.isArray(x) && x.every((x1) => (x1 === "x" || x1 === "y")))))
  )
}

export function isPlotList(v: unknown): v is Narrowed<Schemas['PlotList']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isPlotDetail)) &&
    typeof o.total === 'number'
  )
}

export function isReviewState(v: unknown): v is Narrowed<Schemas['ReviewState']> {
  return v === "draft" || v === "approving" || v === "approved" || v === "rejected"
}

// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----
// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行

/** GET /api/plots 的 data 载荷守卫 */
export function isPlotsData(v: unknown): v is PlotList {
  return isPlotList(v)
}

/** GET /api/plots/{id} 的 data 载荷守卫 */
export function isPlotsByIdData(v: unknown): v is PlotDetail {
  return isPlotDetail(v)
}
