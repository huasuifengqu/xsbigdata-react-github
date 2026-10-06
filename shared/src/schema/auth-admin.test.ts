import { safeParse } from 'valibot'
import { describe, expect, it } from 'vitest'

import { adminResetPwdSchema, adminSetupSchema, adminChangePwdSchema } from './auth'

/**
 * 管理端账号 schema 补臂(既有 auth.test.ts 钉强度与改密主路径,这里钉 setup/reset
 * 及一致性 rawCheck 的「未定型早退」分支:基础档位未过时不再叠加一致性判定)。
 */
describe('adminSetupSchema', () => {
  it('两次输入一致且达 10 位强度即通过', () => {
    expect(
      safeParse(adminSetupSchema, { password: 'Harvest#Xishan2026', confirm: 'Harvest#Xishan2026' }).success,
    ).toBe(true)
  })

  it('两次输入不一致 → 挂到 confirm 报一致性文案', () => {
    const result = safeParse(adminSetupSchema, { password: 'Harvest#Xishan2026', confirm: 'Harvest#Xishan2027' })
    expect(result.success).toBe(false)
    expect(result.issues?.some((i) => i.message.includes('两次输入的密码不一致'))).toBe(true)
  })

  it('密码不足 10 位报强度文案', () => {
    const result = safeParse(adminSetupSchema, { password: 'Abc123', confirm: 'Abc123' })
    expect(result.issues?.some((i) => i.message.includes('密码至少 10 位'))).toBe(true)
  })

  it('确认密码占位必填', () => {
    const result = safeParse(adminSetupSchema, { password: 'Harvest#Xishan2026', confirm: '' })
    expect(result.issues?.some((i) => i.message.includes('请再次输入密码'))).toBe(true)
  })
})

describe('adminResetPwdSchema', () => {
  it('与服务端同口径:字母+数字且满 10 位通过', () => {
    expect(safeParse(adminResetPwdSchema, { password: 'Harvest#Xishan2026' }).success).toBe(true)
  })

  it('不达标给完整强度文案', () => {
    const result = safeParse(adminResetPwdSchema, { password: 'Abcdef12' })
    expect(
      result.issues?.some((i) => i.message.includes('密码至少 10 位,且同时包含字母和数字')),
    ).toBe(true)
  })
})

describe('一致性 rawCheck 的未定型早退(三 schema 同款)', () => {
  it('字段类型漂移致基础档未定型(如原密码传数字)时早退,不叠加「两次不一致」', () => {
    const result = safeParse(adminChangePwdSchema, {
      oldPassword: 42,
      password: 'Harvest#Xishan2026',
      confirm: '另一个值',
    })
    expect(result.success).toBe(false)
    expect(result.issues?.some((i) => i.message.includes('两次输入的密码不一致'))).toBe(false)
  })

  it('setup 同款:确认密码缺交时早退,只报基础问题', () => {
    const result = safeParse(adminSetupSchema, { password: 'Harvest#Xishan2026' })
    expect(result.success).toBe(false)
    expect(result.issues?.some((i) => i.message.includes('两次输入的密码不一致'))).toBe(false)
  })
})
