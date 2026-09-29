/**
 * 附件/图片直出 `<a href>`/`<img src>` 前的伪协议闸(两端共用):拒 javascript:/data:
 * 等伪协议与 `//`、`\` 变形。注意边界:此处放行任意 http(s) 绝对地址——域名级收紧由
 * 后端形状校验承担(PortalSupplyRules 锚定正则,写入路径只收 /portal-files 站内产物),
 * 本函数是"兜历史数据与直改库"的第二层,只负责伪协议不负责外域(2026-09-28 B17 澄清)。
 */

/** 仅站内相对路径(/ 开头且非 //、不含 \)与 http(s) 绝对地址;非法返回 null。 */
export function safeAttachmentHref(raw: string): string | null {
  if (!raw) return null
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\')) return raw
  if (/^https?:\/\//i.test(raw)) return raw
  return null
}
