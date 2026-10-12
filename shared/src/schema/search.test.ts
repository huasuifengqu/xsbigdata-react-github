import { parse } from 'valibot'
import { describe, expect, it } from 'vitest'

import { loginSearchSchema } from './search'

/**
 * validateSearch 入口的表驱动:查询串形态与回落口径(TanStack 经 Standard Schema 调到这里)。
 * reason 的合法值只有 'expired'(sessionRedirect 的 401 跳转附带),脏值剥成 undefined。
 */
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

  it('reason=expired:原样透传(登录页据此展示会话失效横幅)', () => {
    expect(parse(loginSearchSchema, { reason: 'expired' })).toStrictEqual({ reason: 'expired' })
  })

  it('脏 reason(枚举外值):剥成 undefined,登录页不误显横幅,不打崩路由校验', () => {
    // 脏值落 undefined(键或在但值恒 undefined),TanStack 序列化时省略,等同无参
    const parsed = parse(loginSearchSchema, { reason: 'junk' })
    expect(parsed.reason).toBeUndefined()
    expect(parsed.redirect).toBeUndefined()
  })

  it('redirect 与 reason 可并存(401 跳转目标的完整形态)', () => {
    expect(
      parse(loginSearchSchema, { redirect: '/nyzy/system/user', reason: 'expired' }),
    ).toStrictEqual({ redirect: '/nyzy/system/user', reason: 'expired' })
  })
})
