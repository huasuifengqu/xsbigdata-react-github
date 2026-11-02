// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（portal 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'
import { isPasswordPolicyDescription, isPortalProjectItemStatus, isPortalSupplyCategory, isPortalSupplyStatus, isPortalUserLevel, isPortalUserStatus } from './common.guards'
import type { PasswordPolicyDescription } from './common.guards'

type Schemas = components['schemas']

/** ArticleDetailItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ArticleDetailItem = Narrowed<Schemas['ArticleDetailItem']>

/** ArticleListItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ArticleListItem = Narrowed<Schemas['ArticleListItem']>

/** AttachmentItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type AttachmentItem = Narrowed<Schemas['AttachmentItem']>

/** CategoryItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type CategoryItem = Narrowed<Schemas['CategoryItem']>

/** ExpertThreadItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ExpertThreadItem = Narrowed<Schemas['ExpertThreadItem']>

/** MessageItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MessageItem = Narrowed<Schemas['MessageItem']>

/** MyAcceptanceItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MyAcceptanceItem = Narrowed<Schemas['MyAcceptanceItem']>

/** MyApplyItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MyApplyItem = Narrowed<Schemas['MyApplyItem']>

/** MySupplyDetail（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MySupplyDetail = Narrowed<Schemas['MySupplyDetail']>

/** MySupplyItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MySupplyItem = Narrowed<Schemas['MySupplyItem']>

/** PagedResultOfArticleListItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfArticleListItem = Narrowed<Schemas['PagedResultOfArticleListItem']>

/** PagedResultOfMyApplyItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfMyApplyItem = Narrowed<Schemas['PagedResultOfMyApplyItem']>

/** PagedResultOfMySupplyItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfMySupplyItem = Narrowed<Schemas['PagedResultOfMySupplyItem']>

/** PagedResultOfPublicityListItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfPublicityListItem = Narrowed<Schemas['PagedResultOfPublicityListItem']>

/** PagedResultOfSupplyListItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfSupplyListItem = Narrowed<Schemas['PagedResultOfSupplyListItem']>

/** PortalMessageSender（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalMessageSender = Narrowed<Schemas['PortalMessageSender']>

/** PortalProfile（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalProfile = Narrowed<Schemas['PortalProfile']>

/** PortalSessionUser（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalSessionUser = Narrowed<Schemas['PortalSessionUser']>

/** PortalStateResponse（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalStateResponse = Narrowed<Schemas['PortalStateResponse']>

/** PublicityDetailItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PublicityDetailItem = Narrowed<Schemas['PublicityDetailItem']>

/** PublicityListItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PublicityListItem = Narrowed<Schemas['PublicityListItem']>

/** SiteInfo（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SiteInfo = Narrowed<Schemas['SiteInfo']>

/** SupplyListItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SupplyListItem = Narrowed<Schemas['SupplyListItem']>

export function isArticleDetailItem(v: unknown): v is Narrowed<Schemas['ArticleDetailItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.title === 'string' &&
    typeof o.categorySlug === 'string' &&
    typeof o.contentHtml === 'string' &&
    (o.source === null || typeof o.source === 'string') &&
    typeof o.publishedAt === 'string'
  )
}

export function isArticleListItem(v: unknown): v is Narrowed<Schemas['ArticleListItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.title === 'string' &&
    (o.summary === null || typeof o.summary === 'string') &&
    typeof o.categorySlug === 'string' &&
    typeof o.publishedAt === 'string'
  )
}

export function isCategoryItem(v: unknown): v is Narrowed<Schemas['CategoryItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    typeof o.slug === 'string' &&
    typeof o.sortOrder === 'number'
  )
}

export function isExpertThreadItem(v: unknown): v is Narrowed<Schemas['ExpertThreadItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.userId === 'number' &&
    (o.userName === null || typeof o.userName === 'string') &&
    typeof o.unreadCount === 'number' &&
    typeof o.lastContent === 'string' &&
    typeof o.lastTime === 'string'
  )
}

export function isMessageItem(v: unknown): v is Narrowed<Schemas['MessageItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    isPortalMessageSender(o.sender) &&
    (o.senderName === null || typeof o.senderName === 'string') &&
    typeof o.content === 'string' &&
    typeof o.createTime === 'string'
  )
}

export function isMyAcceptanceItem(v: unknown): v is Narrowed<Schemas['MyAcceptanceItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.applyId === 'number' &&
    typeof o.applyTitle === 'string' &&
    typeof o.publicityTitle === 'string' &&
    typeof o.digest === 'string' &&
    typeof o.passed === 'boolean' &&
    typeof o.createTime === 'string'
  )
}

export function isMyApplyItem(v: unknown): v is Narrowed<Schemas['MyApplyItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.publicityId === 'number' &&
    typeof o.publicityTitle === 'string' &&
    typeof o.title === 'string' &&
    isPortalProjectItemStatus(o.status) &&
    (o.rejectReason === null || typeof o.rejectReason === 'string') &&
    (o.acceptanceDigest === null || typeof o.acceptanceDigest === 'string') &&
    (o.acceptancePassed === null || typeof o.acceptancePassed === 'boolean') &&
    (o.acceptanceTime === null || typeof o.acceptanceTime === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isMySupplyDetail(v: unknown): v is Narrowed<Schemas['MySupplyDetail']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    isPortalSupplyCategory(o.category) &&
    typeof o.title === 'string' &&
    typeof o.content === 'string' &&
    (o.contactName === null || typeof o.contactName === 'string') &&
    typeof o.contactPhone === 'string' &&
    (o.images === null || typeof o.images === 'string') &&
    isPortalSupplyStatus(o.status) &&
    (o.rejectReason === null || typeof o.rejectReason === 'string') &&
    typeof o.createTime === 'string' &&
    typeof o.updateTime === 'string'
  )
}

export function isMySupplyItem(v: unknown): v is Narrowed<Schemas['MySupplyItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    isPortalSupplyCategory(o.category) &&
    typeof o.title === 'string' &&
    isPortalSupplyStatus(o.status) &&
    (o.rejectReason === null || typeof o.rejectReason === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isPagedResultOfArticleListItem(v: unknown): v is Narrowed<Schemas['PagedResultOfArticleListItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isArticleListItem)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfMyApplyItem(v: unknown): v is Narrowed<Schemas['PagedResultOfMyApplyItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isMyApplyItem)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfMySupplyItem(v: unknown): v is Narrowed<Schemas['PagedResultOfMySupplyItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isMySupplyItem)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfPublicityListItem(v: unknown): v is Narrowed<Schemas['PagedResultOfPublicityListItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isPublicityListItem)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfSupplyListItem(v: unknown): v is Narrowed<Schemas['PagedResultOfSupplyListItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isSupplyListItem)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPortalMessageSender(v: unknown): v is Narrowed<Schemas['PortalMessageSender']> {
  return v === "User" || v === "Staff" || v === "Expert"
}

export function isPortalProfile(v: unknown): v is Narrowed<Schemas['PortalProfile']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.loginName === 'string' &&
    (o.customerName === null || typeof o.customerName === 'string') &&
    typeof o.idCardType === 'number' &&
    typeof o.idCardNo === 'string' &&
    typeof o.mobilePhone === 'string' &&
    (o.email === null || typeof o.email === 'string') &&
    isPortalUserLevel(o.level) &&
    (o.companyName === null || typeof o.companyName === 'string') &&
    (o.companyTaxNo === null || typeof o.companyTaxNo === 'string') &&
    (o.bio === null || typeof o.bio === 'string') &&
    isPortalUserStatus(o.status)
  )
}

export function isPortalSessionUser(v: unknown): v is Narrowed<Schemas['PortalSessionUser']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.loginName === 'string' &&
    (o.customerName === null || typeof o.customerName === 'string') &&
    isPortalUserLevel(o.level)
  )
}

export function isPortalStateResponse(v: unknown): v is Narrowed<Schemas['PortalStateResponse']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.authenticated === 'boolean' &&
    (o.user === null || isPortalSessionUser(o.user)) &&
    (o.unreadMessages === undefined || typeof o.unreadMessages === 'number')
  )
}

export function isPublicityDetailItem(v: unknown): v is Narrowed<Schemas['PublicityDetailItem']> {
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
    (o.startDate === null || typeof o.startDate === 'string') &&
    (o.endDate === null || typeof o.endDate === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isPublicityListItem(v: unknown): v is Narrowed<Schemas['PublicityListItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.title === 'string' &&
    (o.author === null || typeof o.author === 'string') &&
    (o.digest === null || typeof o.digest === 'string') &&
    (o.coverImage === null || typeof o.coverImage === 'string') &&
    (o.startDate === null || typeof o.startDate === 'string') &&
    (o.endDate === null || typeof o.endDate === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isSiteInfo(v: unknown): v is Narrowed<Schemas['SiteInfo']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.icpNumber === 'string' &&
    typeof o.policeNumber === 'string'
  )
}

export function isSupplyListItem(v: unknown): v is Narrowed<Schemas['SupplyListItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    isPortalSupplyCategory(o.category) &&
    typeof o.title === 'string' &&
    typeof o.content === 'string' &&
    (o.contactName === null || typeof o.contactName === 'string') &&
    typeof o.contactPhone === 'string' &&
    (o.images === null || typeof o.images === 'string') &&
    typeof o.createTime === 'string'
  )
}

// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----
// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行

/** GET /api/portal/articles 的 data 载荷守卫 */
export function isPortalArticlesData(v: unknown): v is PagedResultOfArticleListItem {
  return isPagedResultOfArticleListItem(v)
}

/** GET /api/portal/articles/{id} 的 data 载荷守卫 */
export function isPortalArticlesByIdData(v: unknown): v is ArticleDetailItem {
  return isArticleDetailItem(v)
}

/** GET /api/portal/auth/me 的 data 载荷守卫 */
export function isPortalAuthMeData(v: unknown): v is PortalProfile {
  return isPortalProfile(v)
}

/** GET /api/portal/auth/password-policy 的 data 载荷守卫 */
export function isPortalAuthPasswordPolicyData(v: unknown): v is PasswordPolicyDescription {
  return isPasswordPolicyDescription(v)
}

/** GET /api/portal/auth/state 的 data 载荷守卫 */
export function isPortalAuthStateData(v: unknown): v is PortalStateResponse {
  return isPortalStateResponse(v)
}

/** GET /api/portal/categories 的 data 载荷守卫 */
export function isPortalCategoriesData(v: unknown): v is CategoryItem[] {
  return (Array.isArray(v) && v.every(isCategoryItem))
}

/** GET /api/portal/expert/messages/threads 的 data 载荷守卫 */
export function isPortalExpertMessagesThreadsData(v: unknown): v is ExpertThreadItem[] {
  return (Array.isArray(v) && v.every(isExpertThreadItem))
}

/** GET /api/portal/expert/messages/{userId} 的 data 载荷守卫 */
export function isPortalExpertMessagesByUserIdData(v: unknown): v is MessageItem[] {
  return (Array.isArray(v) && v.every(isMessageItem))
}

/** GET /api/portal/my/messages 的 data 载荷守卫 */
export function isPortalMyMessagesData(v: unknown): v is MessageItem[] {
  return (Array.isArray(v) && v.every(isMessageItem))
}

/** GET /api/portal/my/projects/acceptances 的 data 载荷守卫 */
export function isPortalMyProjectsAcceptancesData(v: unknown): v is MyAcceptanceItem[] {
  return (Array.isArray(v) && v.every(isMyAcceptanceItem))
}

/** GET /api/portal/my/projects/applies 的 data 载荷守卫 */
export function isPortalMyProjectsAppliesData(v: unknown): v is PagedResultOfMyApplyItem {
  return isPagedResultOfMyApplyItem(v)
}

/** GET /api/portal/my/supply-demands 的 data 载荷守卫 */
export function isPortalMySupplyDemandsData(v: unknown): v is PagedResultOfMySupplyItem {
  return isPagedResultOfMySupplyItem(v)
}

/** GET /api/portal/my/supply-demands/{id} 的 data 载荷守卫 */
export function isPortalMySupplyDemandsByIdData(v: unknown): v is MySupplyDetail {
  return isMySupplyDetail(v)
}

/** GET /api/portal/projects 的 data 载荷守卫 */
export function isPortalProjectsData(v: unknown): v is PagedResultOfPublicityListItem {
  return isPagedResultOfPublicityListItem(v)
}

/** GET /api/portal/projects/{id} 的 data 载荷守卫 */
export function isPortalProjectsByIdData(v: unknown): v is PublicityDetailItem {
  return isPublicityDetailItem(v)
}

/** GET /api/portal/site-info 的 data 载荷守卫 */
export function isPortalSiteInfoData(v: unknown): v is SiteInfo {
  return isSiteInfo(v)
}

/** GET /api/portal/statistics/summary 的 data 载荷守卫 */
export function isPortalStatisticsSummaryData(v: unknown): v is { [key: string]: number } {
  return (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'number'))
}

/** GET /api/portal/supply-demands 的 data 载荷守卫 */
export function isPortalSupplyDemandsData(v: unknown): v is PagedResultOfSupplyListItem {
  return isPagedResultOfSupplyListItem(v)
}

/** GET /api/portal/supply-demands/{id} 的 data 载荷守卫 */
export function isPortalSupplyDemandsByIdData(v: unknown): v is SupplyListItem {
  return isSupplyListItem(v)
}
