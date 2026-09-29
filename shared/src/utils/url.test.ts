import { describe, expect, it } from 'vitest'

import { safeAttachmentHref } from './url'

/**
 * 附件/图片直出的伪协议闸(B17 澄清后的边界):拒 javascript:/data: 伪协议与
 * `//`、`\` 变形;放行站内相对路径与任意 http(s) 绝对地址——域名级收紧由
 * 后端 PortalSupplyRules 锚定正则承担,此处只兜伪协议。
 */
describe('safeAttachmentHref', () => {
  it.each([
    ['/portal-files/202609/abc.jpg', '/portal-files/202609/abc.jpg'],
    ['/portal-files/docs/202609/abc.pdf', '/portal-files/docs/202609/abc.pdf'],
    ['https://example.com/a.png', 'https://example.com/a.png'],
    ['http://example.com/a.png', 'http://example.com/a.png'],
  ])('放行:%s', (raw, expected) => {
    expect(safeAttachmentHref(raw)).toBe(expected)
  })

  it.each([
    ['javascript:alert(1)'],
    ['JAVASCRIPT:alert(1)'],
    ['data:text/html;base64,PHNjcmlwdD4='],
    ['vbscript:msgbox'],
    ['//evil.com/a.png'],
    ['\\evil.com/a.png'],
    ['portal-files/202609/abc.jpg'],
    [''],
  ])('拒绝:%s', (raw) => {
    expect(safeAttachmentHref(raw)).toBeNull()
  })

  it('空串与 null 均安全回落', () => {
    expect(safeAttachmentHref('')).toBeNull()
  })
})
