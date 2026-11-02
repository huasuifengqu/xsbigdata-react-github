// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（跨域共享）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'

type Schemas = components['schemas']

/** JsonElement（XsBigData.Api.json components.schemas）的视图类型：任意 JSON 透传 */
export type JsonElement = unknown

/** MenuNode（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MenuNode = Narrowed<Schemas['MenuNode']>

/** MenuType（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MenuType = Narrowed<Schemas['MenuType']>

/** PasswordPolicyDescription（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PasswordPolicyDescription = Narrowed<Schemas['PasswordPolicyDescription']>

/** PortalProjectItemStatus（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalProjectItemStatus = Narrowed<Schemas['PortalProjectItemStatus']>

/** PortalSupplyCategory（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalSupplyCategory = Narrowed<Schemas['PortalSupplyCategory']>

/** PortalSupplyStatus（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalSupplyStatus = Narrowed<Schemas['PortalSupplyStatus']>

/** PortalUserLevel（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalUserLevel = Narrowed<Schemas['PortalUserLevel']>

/** PortalUserStatus（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PortalUserStatus = Narrowed<Schemas['PortalUserStatus']>

export function isJsonElement(_v: unknown): _v is unknown {
  return true
}

export function isMenuNode(v: unknown): v is Narrowed<Schemas['MenuNode']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    (o.parentId === null || typeof o.parentId === 'number') &&
    typeof o.name === 'string' &&
    (o.path === null || typeof o.path === 'string') &&
    (o.component === null || typeof o.component === 'string') &&
    isMenuType(o.menuType) &&
    (o.perms === null || typeof o.perms === 'string') &&
    (o.icon === null || typeof o.icon === 'string') &&
    typeof o.visible === 'boolean' &&
    typeof o.state === 'boolean' &&
    typeof o.orderBit === 'number' &&
    typeof o.keepAlive === 'boolean' &&
    (Array.isArray(o.children) && o.children.every(isMenuNode))
  )
}

export function isMenuType(v: unknown): v is Narrowed<Schemas['MenuType']> {
  return v === "Directory" || v === "Page" || v === "Button"
}

export function isPasswordPolicyDescription(v: unknown): v is Narrowed<Schemas['PasswordPolicyDescription']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.description === 'string'
  )
}

export function isPortalProjectItemStatus(v: unknown): v is Narrowed<Schemas['PortalProjectItemStatus']> {
  return v === "Pending" || v === "Approved" || v === "Withdrawn" || v === "Rejected"
}

export function isPortalSupplyCategory(v: unknown): v is Narrowed<Schemas['PortalSupplyCategory']> {
  return v === "Land" || v === "FarmInput" || v === "Product" || v === "Logistics" || v === "Labor" || v === "Machinery" || v === "Other"
}

export function isPortalSupplyStatus(v: unknown): v is Narrowed<Schemas['PortalSupplyStatus']> {
  return v === "PendingReview" || v === "Published" || v === "Rejected" || v === "Withdrawn"
}

export function isPortalUserLevel(v: unknown): v is Narrowed<Schemas['PortalUserLevel']> {
  return v === "Enterprise" || v === "Personal" || v === "Expert"
}

export function isPortalUserStatus(v: unknown): v is Narrowed<Schemas['PortalUserStatus']> {
  return v === "Pending" || v === "Approved" || v === "Rejected"
}
