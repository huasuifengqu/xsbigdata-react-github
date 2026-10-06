import * as v from 'valibot'

/**
 * 登录页查询串 schema(双端共用):redirect 回跳地址,validateSearch 直传
 * (valibot 1.0+ Standard Schema,TanStack Router 原生消费)。
 * 组合口径:缺失 → undefined(不序列化,地址栏裸路径,"默认值不落 URL");
 * 值非字符串(手工拼串/脏查询)→ ''(safeRedirect 白名单拒绝,回落首屏)——
 * 与旧 URLSearchParams 临时内核的宽口行为等价,脏值不再有打崩路由校验的面;
 * 路径合法性不在这里判,schema 只管形状,白名单判定归 safeRedirect 单点。
 */
export const loginSearchSchema = v.object({
  redirect: v.optional(v.fallback(v.string(), '')),
})

export type LoginSearch = v.InferOutput<typeof loginSearchSchema>
