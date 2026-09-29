import { describe, expect, it } from 'vitest'

import { toSupplyBody } from './supply'

/**
 * 供需提交映射单测(R3-3):钉住空值折叠(undefined/空串 → 键缺席)与
 * 图片逗号串拼接的边界——口径漂移先在这里红。
 */

const BASE = {
  title: '转让闲置拖拉机',
  content: '九成新,手续齐全,价格面议',
  contactPhone: '13800001111',
}

describe('toSupplyBody', () => {
  it('全字段表单值产出完整写体', () => {
    expect(
      toSupplyBody({ ...BASE, contactName: '张三' }, { category: 'Machinery', images: [] }),
    ).toEqual({
      category: 'Machinery',
      title: BASE.title,
      content: BASE.content,
      contactName: '张三',
      contactPhone: BASE.contactPhone,
      images: undefined,
    })
  })

  it('contactName 空串折叠为 undefined(选填省略口径)', () => {
    const body = toSupplyBody({ ...BASE, contactName: '' }, { category: 'Land', images: [] })
    expect(body.contactName).toBeUndefined()
  })

  it('contactName 键缺席(undefined)同样折叠为 undefined', () => {
    const body = toSupplyBody({ ...BASE, contactName: undefined }, { category: 'Land', images: [] })
    expect(body.contactName).toBeUndefined()
  })

  it('images 空数组折叠为 undefined', () => {
    const body = toSupplyBody({ ...BASE, contactName: '张三' }, { category: 'Product', images: [] })
    expect(body.images).toBeUndefined()
  })

  it('images 多张以逗号串拼接(服务端按逗号拆分的既定契约)', () => {
    const body = toSupplyBody(
      { ...BASE, contactName: '张三' },
      { category: 'Product', images: ['https://a/1.webp', 'https://a/2.webp', 'https://a/3.webp'] },
    )
    expect(body.images).toBe('https://a/1.webp,https://a/2.webp,https://a/3.webp')
  })

  it('images 单张不引逗号', () => {
    const body = toSupplyBody(
      { ...BASE, contactName: '张三' },
      { category: 'Other', images: ['https://a/only.webp'] },
    )
    expect(body.images).toBe('https://a/only.webp')
  })
})
