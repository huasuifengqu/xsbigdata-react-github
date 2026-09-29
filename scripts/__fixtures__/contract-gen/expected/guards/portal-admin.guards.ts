// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（portal-admin 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'

type Schemas = components['schemas']
