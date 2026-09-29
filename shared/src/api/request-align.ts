/**
 * 写路径的编译期对账机制(R1-5):读响应在 API 边界有生成守卫校核,写请求体的形状漂移只有这里能抓。
 * 本文件只承载纯类型机制;对账表按端登记(web/src/api/request-align.ts 与
 * portal/src/api/request-align.ts)——表要 import 各自端的写体视图,放 shared 会造成
 * 跨工作区反向拉源码,破坏双 SPA 的编译边界。
 *
 * 每条对账问的是「前端请求视图的每个键,在服务端请求 schema 里都还在,且视图的取值档位
 * 仍在服务端档位 ∪ undefined 之内」——服务端改名/删字段/收紧类型,tsc 在对账表的
 * satisfies 行当场红,而不是等到运行期 400。反方向(服务端新增必填字段)不在此判:
 * 那是对既有客户端的破坏性变更,由契约文档基线重跑 diff 兜住(contracts:check)。
 *
 * 请求视图保持手写是既定口径(exactOptionalPropertyTypes 下请求侧需要显式 `| undefined`
 * 的传参语义,null→undefined、可变数组、number 档收窄都发生在这一侧),对账只钉「漂移」,
 * 不收回窄。新写请求体在对应端的对账表登记一条;对应生成 schema 名见 XsBigData.Api.json
 * 的 components.schemas。
 */

import type { components } from './contracts/schema'

export type Schemas = components['schemas']

/** 单键判定:键在服务端不存在(改名/删字段)或取值档位超出(类型漂移)都判 0,其余 true */
type KeyAligned<V, S, K extends keyof V> = K extends keyof S
  ? [V[K]] extends [S[K] | undefined]
    ? true
    : 0
  : 0

/** 全键归一:任一键 0 → 整体 never,对账表的对应字面量 true 即编译红 */
export type RequestAligned<V, S> = {
  [K in keyof V]-?: KeyAligned<V, S, K>
} extends { [K in keyof V]-?: true }
  ? true
  : never
