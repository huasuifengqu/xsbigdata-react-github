/**
 * 会话失效统一跳转(R4-1/R7-2 的 401 单点):web 的 http 基座、web 的 SignalR 重连判定、
 * portal 的 http 基座三处"整页回登录页"自此共用同一实现——豁免前缀(登录/注册/初始化页
 * 自身不再跳)与回跳地址拼接只写一遍。整页跳转(逃出 SPA)同时重置全部内存状态并重签防伪令牌对。
 * 跳转目标统一带 `reason=expired`(loginSearchSchema 的枚举字面量,脏值剥除):
 * 登录页据此展示"登录已过期,请重新登录"警示横幅(#5 会话失效带提示);主动登出走同一
 * 出口,横幅文案同为"请重新登录"的中性口径,不为登出单开分支(单点不扩散)。
 */
export function redirectToLogin(opts: {
  currentPath: string
  search?: string
  /** 自身已是登录相关页时不再跳(防循环)。 */
  exemptPrefixes: readonly string[]
}): void {
  if (opts.exemptPrefixes.some((p) => opts.currentPath.startsWith(p))) return
  const redirect = encodeURIComponent(opts.currentPath + (opts.search ?? ''))
  window.location.assign(`/login?redirect=${redirect}&reason=expired`)
}

/** 登录成功回跳地址白名单校验(开放重定向加固,双端单点 R6 复审收编):
 * 仅接受站内绝对路径(以 / 开头且非 //),反斜杠变体(/\evil.com)一并拦截
 * ——部分浏览器会把它归一化为 /。非法返回 null,兜底由调用方定
 * (管理端:首个可见菜单页;门户:首页)。 */
export function safeRedirect(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null
  return raw
}
