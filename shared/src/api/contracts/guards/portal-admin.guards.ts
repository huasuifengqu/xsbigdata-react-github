// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（portal-admin 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'
import { isPortalProjectItemStatus, isPortalSupplyCategory, isPortalSupplyStatus, isPortalUserLevel, isPortalUserStatus } from './common.guards'

type Schemas = components['schemas']

/** PagedResultOfPortalAcceptanceRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfPortalAcceptanceRow = Narrowed<Schemas['PagedResultOfPortalAcceptanceRow']>

/** PagedResultOfPortalAdminSupplyRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfPortalAdminSupplyRow = Narrowed<Schemas['PagedResultOfPortalAdminSupplyRow']>

/** PagedResultOfPortalAdminUserRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfPortalAdminUserRow = Narrowed<Schemas['PagedResultOfPortalAdminUserRow']>

/** PagedResultOfPortalApplyRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfPortalApplyRow = Narrowed<Schemas['PagedResultOfPortalApplyRow']>

/** PagedResultOfPortalPublicityRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfPortalPublicityRow = Narrowed<Schemas['PagedResultOfPortalPublicityRow']>

/** PortalAcceptanceRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalAcceptanceRow = Narrowed<Schemas['PortalAcceptanceRow']>

/** PortalAdminSupplyRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalAdminSupplyRow = Narrowed<Schemas['PortalAdminSupplyRow']>

/** PortalAdminUserRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalAdminUserRow = Narrowed<Schemas['PortalAdminUserRow']>

/** PortalApplyRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalApplyRow = Narrowed<Schemas['PortalApplyRow']>

/** PortalMessageRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalMessageRow = Narrowed<Schemas['PortalMessageRow']>

/** PortalPublicityDetail（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalPublicityDetail = Narrowed<Schemas['PortalPublicityDetail']>

/** PortalPublicityRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalPublicityRow = Narrowed<Schemas['PortalPublicityRow']>

/** PortalThreadRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalThreadRow = Narrowed<Schemas['PortalThreadRow']>

export function isPagedResultOfPortalAcceptanceRow(v: unknown): v is Narrowed<Schemas['PagedResultOfPortalAcceptanceRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isPortalAcceptanceRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfPortalAdminSupplyRow(v: unknown): v is Narrowed<Schemas['PagedResultOfPortalAdminSupplyRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isPortalAdminSupplyRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfPortalAdminUserRow(v: unknown): v is Narrowed<Schemas['PagedResultOfPortalAdminUserRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isPortalAdminUserRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfPortalApplyRow(v: unknown): v is Narrowed<Schemas['PagedResultOfPortalApplyRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isPortalApplyRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfPortalPublicityRow(v: unknown): v is Narrowed<Schemas['PagedResultOfPortalPublicityRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isPortalPublicityRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPortalAcceptanceRow(v: unknown): v is Narrowed<Schemas['PortalAcceptanceRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.applyId === 'number' &&
    typeof o.applyTitle === 'string' &&
    typeof o.loginName === 'string' &&
    typeof o.digest === 'string' &&
    typeof o.passed === 'boolean' &&
    typeof o.createTime === 'string'
  )
}

export function isPortalAdminSupplyRow(v: unknown): v is Narrowed<Schemas['PortalAdminSupplyRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.title === 'string' &&
    isPortalSupplyCategory(o.category) &&
    typeof o.content === 'string' &&
    typeof o.contactPhone === 'string' &&
    (o.images === null || typeof o.images === 'string') &&
    isPortalSupplyStatus(o.status) &&
    (o.rejectReason === null || typeof o.rejectReason === 'string') &&
    typeof o.loginName === 'string' &&
    typeof o.createTime === 'string'
  )
}

export function isPortalAdminUserRow(v: unknown): v is Narrowed<Schemas['PortalAdminUserRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.loginName === 'string' &&
    (o.customerName === null || typeof o.customerName === 'string') &&
    typeof o.mobilePhone === 'string' &&
    isPortalUserLevel(o.level) &&
    (o.companyName === null || typeof o.companyName === 'string') &&
    isPortalUserStatus(o.status) &&
    (o.rejectReason === null || typeof o.rejectReason === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isPortalApplyRow(v: unknown): v is Narrowed<Schemas['PortalApplyRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.publicityTitle === 'string' &&
    typeof o.loginName === 'string' &&
    (o.customerName === null || typeof o.customerName === 'string') &&
    typeof o.title === 'string' &&
    (o.digest === null || typeof o.digest === 'string') &&
    (o.attachments === null || typeof o.attachments === 'string') &&
    isPortalProjectItemStatus(o.status) &&
    (o.rejectReason === null || typeof o.rejectReason === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isPortalMessageRow(v: unknown): v is Narrowed<Schemas['PortalMessageRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.sender === 'number' &&
    (o.senderName === null || typeof o.senderName === 'string') &&
    typeof o.content === 'string' &&
    typeof o.createTime === 'string'
  )
}

export function isPortalPublicityDetail(v: unknown): v is Narrowed<Schemas['PortalPublicityDetail']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.title === 'string' &&
    (o.author === null || typeof o.author === 'string') &&
    (o.digest === null || typeof o.digest === 'string') &&
    typeof o.contentHtml === 'string' &&
    (o.coverImage === null || typeof o.coverImage === 'string') &&
    (o.sourceUrl === null || typeof o.sourceUrl === 'string') &&
    typeof o.active === 'boolean' &&
    (o.startDate === null || typeof o.startDate === 'string') &&
    (o.endDate === null || typeof o.endDate === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isPortalPublicityRow(v: unknown): v is Narrowed<Schemas['PortalPublicityRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.title === 'string' &&
    (o.author === null || typeof o.author === 'string') &&
    (o.digest === null || typeof o.digest === 'string') &&
    (o.coverImage === null || typeof o.coverImage === 'string') &&
    (o.sourceUrl === null || typeof o.sourceUrl === 'string') &&
    typeof o.active === 'boolean' &&
    (o.startDate === null || typeof o.startDate === 'string') &&
    (o.endDate === null || typeof o.endDate === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isPortalThreadRow(v: unknown): v is Narrowed<Schemas['PortalThreadRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.userId === 'number' &&
    typeof o.loginName === 'string' &&
    (o.customerName === null || typeof o.customerName === 'string') &&
    typeof o.unread === 'number' &&
    typeof o.lastContent === 'string' &&
    typeof o.lastTime === 'string'
  )
}

// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----
// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行

/** GET /api/portal-admin/messages/threads 的 data 载荷守卫 */
export function isPortalAdminMessagesThreadsData(v: unknown): v is PortalThreadRow[] {
  return (Array.isArray(v) && v.every(isPortalThreadRow))
}

/** GET /api/portal-admin/messages/{userId} 的 data 载荷守卫 */
export function isPortalAdminMessagesByUserIdData(v: unknown): v is PortalMessageRow[] {
  return (Array.isArray(v) && v.every(isPortalMessageRow))
}

/** GET /api/portal-admin/project-acceptances 的 data 载荷守卫 */
export function isPortalAdminProjectAcceptancesData(v: unknown): v is PagedResultOfPortalAcceptanceRow {
  return isPagedResultOfPortalAcceptanceRow(v)
}

/** GET /api/portal-admin/project-applies 的 data 载荷守卫 */
export function isPortalAdminProjectAppliesData(v: unknown): v is PagedResultOfPortalApplyRow {
  return isPagedResultOfPortalApplyRow(v)
}

/** GET /api/portal-admin/project-publicities 的 data 载荷守卫 */
export function isPortalAdminProjectPublicitiesData(v: unknown): v is PagedResultOfPortalPublicityRow {
  return isPagedResultOfPortalPublicityRow(v)
}

/** GET /api/portal-admin/project-publicities/{id} 的 data 载荷守卫 */
export function isPortalAdminProjectPublicitiesByIdData(v: unknown): v is PortalPublicityDetail {
  return isPortalPublicityDetail(v)
}

/** GET /api/portal-admin/supply-demands 的 data 载荷守卫 */
export function isPortalAdminSupplyDemandsData(v: unknown): v is PagedResultOfPortalAdminSupplyRow {
  return isPagedResultOfPortalAdminSupplyRow(v)
}

/** GET /api/portal-admin/users 的 data 载荷守卫 */
export function isPortalAdminUsersData(v: unknown): v is PagedResultOfPortalAdminUserRow {
  return isPagedResultOfPortalAdminUserRow(v)
}
