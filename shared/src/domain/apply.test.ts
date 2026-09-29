import { describe, expect, it } from 'vitest'

import { toApplyBody } from './apply'

/**
 * 项目申报提交映射单测(R3-3):钉住 digest/attachments 的空值折叠与
 * 附件逗号串拼接边界——口径漂移先在这里红。
 */

const BASE = { title: '「智慧稻田」申报' }

describe('toApplyBody', () => {
  it('公示 id 原样透传,全字段产出完整写体', () => {
    expect(toApplyBody({ ...BASE, digest: '预计亩产提升一成' }, 42, ['https://a/doc.pdf'])).toEqual(
      {
        publicityId: 42,
        title: BASE.title,
        digest: '预计亩产提升一成',
        attachments: 'https://a/doc.pdf',
      },
    )
  })

  it('digest 空串折叠为 undefined(选填省略口径)', () => {
    const body = toApplyBody({ ...BASE, digest: '' }, 7, [])
    expect(body.digest).toBeUndefined()
  })

  it('digest 键缺席(undefined)同样折叠为 undefined', () => {
    const body = toApplyBody({ ...BASE, digest: undefined }, 7, [])
    expect(body.digest).toBeUndefined()
  })

  it('attachments 空数组折叠为 undefined', () => {
    const body = toApplyBody({ ...BASE, digest: '说明' }, 7, [])
    expect(body.attachments).toBeUndefined()
  })

  it('attachments 多个以逗号串拼接', () => {
    const body = toApplyBody({ ...BASE, digest: '说明' }, 7, [
      'https://a/1.pdf',
      'https://a/2.docx',
    ])
    expect(body.attachments).toBe('https://a/1.pdf,https://a/2.docx')
  })
})
