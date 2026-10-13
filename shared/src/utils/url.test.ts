// @vitest-environment jsdom
// 环境声明理由:实现改为 new URL(raw, location.origin) 归一判定(与浏览器导航同源),
// 依赖 DOM 的 location——node 打底环境下无此全局,按 shared/vitest.config.ts 头注的
// 「需要 DOM 的文件用文件级声明按需开」口径切 jsdom。
import { describe, expect, it } from 'vitest'

import { isSameOriginHttpUrl, safeAttachmentHref } from './url'

/**
 * 附件/图片直出的伪协议闸(B17 澄清后的边界):拒 javascript:/data: 伪协议与
 * `//`、`\` 运行时漂移形态;放行站内绝对路径与任意 http(s) 绝对地址——域名级收紧由
 * 后端 PortalSupplyRules 锚定正则承担,此处只兜伪协议。
 * new URL 归一改版补充:大小写协议、前导空白、混合大小写伪协议与站内判定 helper 的用例。
 */
describe('safeAttachmentHref', () => {
  it.each([
    ['/portal-files/202609/abc.jpg', '/portal-files/202609/abc.jpg'],
    ['/portal-files/docs/202609/abc.pdf', '/portal-files/docs/202609/abc.pdf'],
    ['https://example.com/a.png', 'https://example.com/a.png'],
    ['http://example.com/a.png', 'http://example.com/a.png'],
    // 大小写协议:URL 解析器把 protocol 归一为小写,大写写法与浏览器导航同判
    ['HTTPS://EXAMPLE.COM/A.PNG', 'HTTPS://EXAMPLE.COM/A.PNG'],
  ])('放行:%s', (raw, expected) => {
    expect(safeAttachmentHref(raw)).toBe(expected)
  })

  it.each([
    ['javascript:alert(1)'],
    ['JAVASCRIPT:alert(1)'],
    // 大小写混合伪协议:协议串解析后恒小写,拼写字面形态不可绕过
    ['JavaScript:alert(1)'],
    ['data:text/html;base64,PHNjcmlwdD4='],
    ['vbscript:msgbox'],
    ['//evil.com/a.png'],
    ['\\evil.com/a.png'],
    // 形态白名单只认规整站内产物:前导空白非 / 开头形态,不属白名单口径
    [' /portal-files/202609/abc.jpg'],
    ['portal-files/202609/abc.jpg'],
    [''],
  ])('拒绝:%s', (raw) => {
    expect(safeAttachmentHref(raw)).toBeNull()
  })

  it('空串与 null 均安全回落', () => {
    expect(safeAttachmentHref('')).toBeNull()
  })
})

describe('isSameOriginHttpUrl', () => {
  const origin = window.location.origin

  it.each([
    ['/nyzy/system/user'],
    ['/user?id=7&tab=base'],
    ['/portal-files/202609/abc.jpg'],
    // 历史逐字符 `\` 排除退役:路径内反斜杠被解析器折算成 /,折算后同源即放行(与浏览器导航同构)
    ['/portal-files/a\\b.jpg'],
  ])('站内绝对路径同源:%s', (raw) => {
    expect(isSameOriginHttpUrl(raw, origin)).toBe(true)
  })

  it.each([
    // 输入域为 / 开头形态(两处调用方均有形态闸前置):折算出真实目标漂移到他源即拒
    ['//evil.com'],
    ['///evil.com'],
    ['/\\evil.com'],
    ['https://evil.com'],
  ])('变形与外域漂移即非站内:%s', (raw) => {
    expect(isSameOriginHttpUrl(raw, origin)).toBe(false)
  })

  it('空串解析为基座本身返回 true:空值由调用方先挡(safeAttachmentHref/safeRedirect 均有空值闸)', () => {
    expect(isSameOriginHttpUrl('', origin)).toBe(true)
  })
})
