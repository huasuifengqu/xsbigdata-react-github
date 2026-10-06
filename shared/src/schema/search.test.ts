import { parse } from 'valibot'
import { describe, expect, it } from 'vitest'

import { loginSearchSchema } from './search'

/** validateSearch 入口的表驱动:四类查询串形态与回落口径(TanStack 经 Standard Schema 调到这里)。 */
describe('loginSearchSchema', () => {
  it('缺失 redirect:键不出现,地址栏裸路径(默认值不落 URL)', () => {
    expect(parse(loginSearchSchema, {})).toStrictEqual({})
  })

  it('合法相对路径:原样透传', () => {
    expect(parse(loginSearchSchema, { redirect: '/nyzy/system/user' })).toStrictEqual({
      redirect: '/nyzy/system/user',
    })
  })

  it('脏值(非字符串):回落空串,交 safeRedirect 白名单拒绝', () => {
    expect(parse(loginSearchSchema, { redirect: 123 })).toStrictEqual({ redirect: '' })
  })

  it('空串:形状合法但路径合法性不越权判定(归 safeRedirect)', () => {
    expect(parse(loginSearchSchema, { redirect: '' })).toStrictEqual({ redirect: '' })
  })
})
