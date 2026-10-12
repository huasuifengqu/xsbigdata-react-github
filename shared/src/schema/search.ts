import * as v from 'valibot'

/**
 * 登录页查询串 schema(双端共用):redirect 回跳地址 + reason 会话失效原因,validateSearch
 * 直传(valibot 1.0+ Standard Schema,TanStack Router 原生消费)。
 * 组合口径:缺失 → undefined(不序列化,地址栏裸路径,"默认值不落 URL");
 * redirect 值非字符串(手工拼串/脏查询)→ ''(safeRedirect 白名单拒绝,回落首屏)——
 * 与旧 URLSearchParams 临时内核的宽口行为等价,脏值不再有打崩路由校验的面;
 * reason 仅认 `expired`(sessionRedirect 的 401/会话失效跳转附带,登录页据此展示
 * "登录已过期"横幅),脏值经 fallback 剥成 undefined(不序列化,等同无参);
 * 路径合法性不在这里判,schema 只管形状,白名单判定归 safeRedirect 单点。
 */
export const loginSearchSchema = v.object({
  redirect: v.optional(v.fallback(v.string(), '')),
  // 内层 optional 把 undefined 并入产出型,fallback 才能合法回落 undefined(脏值剥除)
  reason: v.optional(v.fallback(v.optional(v.picklist(['expired'])), undefined)),
})
