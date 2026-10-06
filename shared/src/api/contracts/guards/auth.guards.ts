// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（auth 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'
import { isMenuNode, isPasswordPolicyDescription } from './common.guards'
import type { PasswordPolicyDescription } from './common.guards'

type Schemas = components['schemas']

/** LoginResult（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type LoginResult = Narrowed<Schemas['LoginResult']>

/** MeResponse（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MeResponse = Narrowed<Schemas['MeResponse']>

/** MeScope（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MeScope = Narrowed<Schemas['MeScope']>

/** MeScopeItem（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MeScopeItem = Narrowed<Schemas['MeScopeItem']>

/** MeUser（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type MeUser = Narrowed<Schemas['MeUser']>

/** PasswordRandomSuggestion（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PasswordRandomSuggestion = Narrowed<Schemas['PasswordRandomSuggestion']>

/** SetupStateResponse（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type SetupStateResponse = Narrowed<Schemas['SetupStateResponse']>

/** TwoFactorConfirmResult（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type TwoFactorConfirmResult = Narrowed<Schemas['TwoFactorConfirmResult']>

/** TwoFactorSetup（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type TwoFactorSetup = Narrowed<Schemas['TwoFactorSetup']>

/** TwoFactorStatusResult（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type TwoFactorStatusResult = Narrowed<Schemas['TwoFactorStatusResult']>

export function isMeResponse(v: unknown): v is Narrowed<Schemas['MeResponse']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    isMeUser(o.user) &&
    (Array.isArray(o.permissions) && o.permissions.every((x) => typeof x === 'string')) &&
    (Array.isArray(o.menus) && o.menus.every(isMenuNode)) &&
    isMeScope(o.scope)
  )
}

export function isMeScope(v: unknown): v is Narrowed<Schemas['MeScope']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.scopeAll === 'boolean' &&
    (Array.isArray(o.bases) && o.bases.every(isMeScopeItem)) &&
    (o.currentBaseId === null || typeof o.currentBaseId === 'number')
  )
}

export function isMeScopeItem(v: unknown): v is Narrowed<Schemas['MeScopeItem']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string'
  )
}

export function isMeUser(v: unknown): v is Narrowed<Schemas['MeUser']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.username === 'string' &&
    typeof o.displayName === 'string' &&
    (Array.isArray(o.roles) && o.roles.every((x) => typeof x === 'string'))
  )
}

export function isPasswordRandomSuggestion(v: unknown): v is Narrowed<Schemas['PasswordRandomSuggestion']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.password === 'string'
  )
}

export function isSetupStateResponse(v: unknown): v is Narrowed<Schemas['SetupStateResponse']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.required === 'boolean'
  )
}

export function isTwoFactorStatusResult(v: unknown): v is Narrowed<Schemas['TwoFactorStatusResult']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.enabled === 'boolean'
  )
}

// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----
// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行

/** GET /api/auth/account/2fa/status 的 data 载荷守卫 */
export function isAuthAccount2faStatusData(v: unknown): v is TwoFactorStatusResult {
  return isTwoFactorStatusResult(v)
}

/** GET /api/auth/me 的 data 载荷守卫 */
export function isAuthMeData(v: unknown): v is MeResponse {
  return isMeResponse(v)
}

/** GET /api/auth/password-policy 的 data 载荷守卫 */
export function isAuthPasswordPolicyData(v: unknown): v is PasswordPolicyDescription {
  return isPasswordPolicyDescription(v)
}

/** GET /api/auth/password-policy/random 的 data 载荷守卫 */
export function isAuthPasswordPolicyRandomData(v: unknown): v is PasswordRandomSuggestion {
  return isPasswordRandomSuggestion(v)
}

/** GET /api/auth/setup-state 的 data 载荷守卫 */
export function isAuthSetupStateData(v: unknown): v is SetupStateResponse {
  return isSetupStateResponse(v)
}
