// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（system 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'
import { isMenuNode } from './common.guards'
import type { MenuNode } from './common.guards'

type Schemas = components['schemas']

/** AuditRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type AuditRow = Narrowed<Schemas['AuditRow']>

/** ExternalSettings（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ExternalSettings = Narrowed<Schemas['ExternalSettings']>

/** MapSettings（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MapSettings = Narrowed<Schemas['MapSettings']>

/** NoticeItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type NoticeItem = Narrowed<Schemas['NoticeItem']>

/** PagedResultOfAuditRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfAuditRow = Narrowed<Schemas['PagedResultOfAuditRow']>

/** PagedResultOfUserRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfUserRow = Narrowed<Schemas['PagedResultOfUserRow']>

/** PasswordPolicySettings（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PasswordPolicySettings = Narrowed<Schemas['PasswordPolicySettings']>

/** ProxyProbeResult（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ProxyProbeResult = Narrowed<Schemas['ProxyProbeResult']>

/** RoleRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type RoleRow = Narrowed<Schemas['RoleRow']>

/** UserRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type UserRow = Narrowed<Schemas['UserRow']>

export function isAuditRow(v: unknown): v is Narrowed<Schemas['AuditRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.operatorId === 'number' &&
    typeof o.operatorName === 'string' &&
    typeof o.eventType === 'string' &&
    typeof o.content === 'string' &&
    (o.clientIp === null || typeof o.clientIp === 'string') &&
    typeof o.createTime === 'string'
  )
}

export function isExternalSettings(v: unknown): v is Narrowed<Schemas['ExternalSettings']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (o.bi9930 === null || typeof o.bi9930 === 'string') &&
    (o.insect === null || typeof o.insect === 'string') &&
    (o.huace === null || typeof o.huace === 'string') &&
    (o.power === null || typeof o.power === 'string')
  )
}

export function isMapSettings(v: unknown): v is Narrowed<Schemas['MapSettings']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (o.provider === null || typeof o.provider === 'string') &&
    (o.keyTencent === null || typeof o.keyTencent === 'string') &&
    (o.keyBaidu === null || typeof o.keyBaidu === 'string') &&
    (o.keyGaode === null || typeof o.keyGaode === 'string')
  )
}

export function isNoticeItem(v: unknown): v is Narrowed<Schemas['NoticeItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.title === 'string' &&
    typeof o.content === 'string' &&
    typeof o.date === 'string'
  )
}

export function isPagedResultOfAuditRow(v: unknown): v is Narrowed<Schemas['PagedResultOfAuditRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isAuditRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfUserRow(v: unknown): v is Narrowed<Schemas['PagedResultOfUserRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isUserRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPasswordPolicySettings(v: unknown): v is Narrowed<Schemas['PasswordPolicySettings']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (o.customDenyTokens === null || typeof o.customDenyTokens === 'string')
  )
}

export function isProxyProbeResult(v: unknown): v is Narrowed<Schemas['ProxyProbeResult']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.reachable === 'boolean' &&
    (o.upstreamStatus === null || typeof o.upstreamStatus === 'number')
  )
}

export function isRoleRow(v: unknown): v is Narrowed<Schemas['RoleRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    (o.remark === null || typeof o.remark === 'string') &&
    typeof o.state === 'boolean' &&
    typeof o.dataScopeAll === 'boolean' &&
    typeof o.createTime === 'string' &&
    typeof o.userCount === 'number' &&
    typeof o.menuCount === 'number'
  )
}

export function isUserRow(v: unknown): v is Narrowed<Schemas['UserRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.username === 'string' &&
    typeof o.displayName === 'string' &&
    typeof o.state === 'boolean' &&
    (o.remark === null || typeof o.remark === 'string') &&
    typeof o.createTime === 'string' &&
    (Array.isArray(o.roles) && o.roles.every((x) => typeof x === 'string')) &&
    (Array.isArray(o.baseNames) && o.baseNames.every((x) => typeof x === 'string'))
  )
}

// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----
// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行

/** GET /api/audit-logs 的 data 载荷守卫 */
export function isAuditLogsData(v: unknown): v is PagedResultOfAuditRow {
  return isPagedResultOfAuditRow(v)
}

/** GET /api/menus 的 data 载荷守卫 */
export function isMenusData(v: unknown): v is MenuNode[] {
  return (Array.isArray(v) && v.every(isMenuNode))
}

/** GET /api/roles 的 data 载荷守卫 */
export function isRolesData(v: unknown): v is RoleRow[] {
  return (Array.isArray(v) && v.every(isRoleRow))
}

/** GET /api/roles/{id}/menus 的 data 载荷守卫 */
export function isRolesByIdMenusData(v: unknown): v is number[] {
  return (Array.isArray(v) && v.every((x) => typeof x === 'number'))
}

/** GET /api/settings/external 的 data 载荷守卫 */
export function isSettingsExternalData(v: unknown): v is ExternalSettings {
  return isExternalSettings(v)
}

/** GET /api/settings/map 的 data 载荷守卫 */
export function isSettingsMapData(v: unknown): v is MapSettings {
  return isMapSettings(v)
}

/** GET /api/settings/notices 的 data 载荷守卫 */
export function isSettingsNoticesData(v: unknown): v is NoticeItem[] {
  return (Array.isArray(v) && v.every(isNoticeItem))
}

/** GET /api/settings/password-policy 的 data 载荷守卫 */
export function isSettingsPasswordPolicyData(v: unknown): v is PasswordPolicySettings {
  return isPasswordPolicySettings(v)
}

/** GET /api/settings/proxy/{service}/probe 的 data 载荷守卫 */
export function isSettingsProxyByServiceProbeData(v: unknown): v is ProxyProbeResult {
  return isProxyProbeResult(v)
}

/** GET /api/users 的 data 载荷守卫 */
export function isUsersData(v: unknown): v is PagedResultOfUserRow {
  return isPagedResultOfUserRow(v)
}

/** GET /api/users/{id}/bases 的 data 载荷守卫 */
export function isUsersByIdBasesData(v: unknown): v is number[] {
  return (Array.isArray(v) && v.every((x) => typeof x === 'number'))
}
