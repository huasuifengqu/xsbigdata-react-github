// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（跨域共享）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'

type Schemas = components['schemas']

/** Actor（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type Actor = Narrowed<Schemas['Actor']>

/** ActorKind（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type ActorKind = Narrowed<Schemas['ActorKind']>

/** PlotCategory（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PlotCategory = Narrowed<Schemas['PlotCategory']>

export function isActor(v: unknown): v is Narrowed<Schemas['Actor']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    typeof o.name === 'string' &&
    isActorKind(o.kind)
  )
}

export function isActorKind(v: unknown): v is Narrowed<Schemas['ActorKind']> {
  return v === "system" || v === "employee"
}

export function isPlotCategory(v: unknown): v is Narrowed<Schemas['PlotCategory']> {
  return v === "official" || v === "workOrder12345"
}
