/**
 * 附件/图片直出 `<a href>`/`<img src>` 前的伪协议闸(两端共用):拒 javascript:/data:
 * 等伪协议与 `//`、`\` 变形。注意边界:此处放行任意 http(s) 绝对地址——域名级收紧由
 * 后端形状校验承担(PortalSupplyRules 锚定正则,写入路径只收 /portal-files 站内产物),
 * 本函数是"兜历史数据与直改库"的第二层,只负责伪协议不负责外域(2026-09-28 B17 澄清)。
 * 判定机制:形态归一交给 new URL 解析器(与浏览器导航同一套解析),不再逐个枚举
 * 字符串黑名单(改一处漏一处的老毛病);站内判定 helper 亦供 sessionRedirect 复用。
 */

/** http(s) 协议判定(URL 解析产物上的共用判据;协议串解析后恒为小写,大小写写法一并覆盖)。 */
function isHttpProtocol(url: URL): boolean {
  return url.protocol === 'http:' || url.protocol === 'https:'
}

/** 尝试按绝对地址解析(无基座);失败返回 null(等价于输入不含合法显式 scheme)。 */
function tryParseAbsolute(raw: string): URL | null {
  try {
    return new URL(raw)
  } catch {
    return null
  }
}

/**
 * 站内地址判定(raw 以 baseOrigin 为基座解析后仍落在同源且协议为 http(s)):
 * 输入域应为「/ 开头的相对引用」——调用方须先卡形态闸与空值(本 helper 不做形状检查,
 * 空串解析为基座本身返回 true)。在此输入域内,协议相对(`//`)与斜杠后反斜杠
 * (`/\evil.com`)由解析器折算出真实目标再比 origin,目标漂移到他源即拒;单反斜杠开头
 * (`\evil.com`)被解析器折算为站内路径而非他源主机,不属本 helper 射程,由调用方形态闸拦截。
 */
export function isSameOriginHttpUrl(raw: string, baseOrigin: string): boolean {
  let url: URL
  try {
    url = new URL(raw, baseOrigin)
  } catch {
    return false
  }
  return isHttpProtocol(url) && url.origin === baseOrigin
}

/**
 * 仅站内绝对路径(/ 开头,经 URL 归一后仍在当前源)与 http(s) 绝对地址;非法返回 null。
 * 历史 `\` 变形逐字符排除退役,拆成两道:形态闸拒 `\` 开头(解析器只把它折算成站内路径),
 * 归一判定拒折算后漂移他源的形态(`/\evil.com`;与浏览器导航口径一致)。
 */
export function safeAttachmentHref(raw: string): string | null {
  if (!raw) return null
  // 显式 scheme 形态(无基座即可解析):仅收 http(s) 绝对地址,伪协议(javascript:/data: 等)就此拒
  const explicit = tryParseAbsolute(raw)
  if (explicit) return isHttpProtocol(explicit) ? raw : null
  // 无显式 scheme:白名单只认站内绝对路径形态(裸相对随页面目录漂移,非站内产物;
  // 斜杠开头的协议相对形态由归一判定按真实漂移目标拒)
  if (!raw.startsWith('/') || raw.startsWith('//')) return null
  // 以当前源为基座归一:`\` 变形折算出的真实目标漂移到他源即拒
  return isSameOriginHttpUrl(raw, location.origin) ? raw : null
}
