import { safeParse } from 'valibot'
import { describe, expect, it } from 'vitest'

import { adminResetPwdSchema, adminSetupSchema, adminChangePwdSchema } from './auth'

/**
 * 管理端账号 schema 补臂(既有 auth.test.ts 钉改密主路径,这里钉 setup/reset
 * 及一致性 rawCheck 的「未定型早退」分支:基础档位未过时不再叠加一致性判定)。
 * 密码方案批次 4 后强度不在前端拦:这里只钉非空/长度上限与一致性结构闸。
 */
describe('adminSetupSchema', () => {
  it('两次输入一致即通过(强度交服务端)', () => {
    expect(
      safeParse(adminSetupSchema, { password: 'Harvest#Xishan2026', confirm: 'Harvest#Xishan2026' })
        .success,
    ).toBe(true)
  })

  it('两次输入不一致 → 挂到 confirm 报一致性文案', () => {
    const result = safeParse(adminSetupSchema, {
      password: 'Harvest#Xishan2026',
      confirm: 'Harvest#Xishan2027',
    })
    expect(result.success).toBe(false)
    expect(result.issues?.some((i) => i.message.includes('两次输入的密码不一致'))).toBe(true)
  })

  it('密码为空报占位文案', () => {
    const result = safeParse(adminSetupSchema, { password: '', confirm: '' })
    expect(result.issues?.some((i) => i.message.includes('请输入密码'))).toBe(true)
  })

  it('密码 129 位报超长文案', () => {
    const long = 'a'.repeat(129)
    const result = safeParse(adminSetupSchema, { password: long, confirm: long })
    expect(result.issues?.some((i) => i.message.includes('至多 128 位'))).toBe(true)
  })

  it('确认密码占位必填', () => {
    const result = safeParse(adminSetupSchema, { password: 'Harvest#Xishan2026', confirm: '' })
    expect(result.issues?.some((i) => i.message.includes('请再次输入密码'))).toBe(true)
  })
})

describe('adminResetPwdSchema', () => {
  it('非空即通过(强度全交服务端权威校验)', () => {
    expect(safeParse(adminResetPwdSchema, { password: 'Harvest#Xishan2026' }).success).toBe(true)
  })

  it('为空给占位文案', () => {
    const result = safeParse(adminResetPwdSchema, { password: '' })
    expect(result.issues?.some((i) => i.message.includes('请输入密码'))).toBe(true)
  })

  it('129 位报超长文案', () => {
    const result = safeParse(adminResetPwdSchema, { password: 'a'.repeat(129) })
    expect(result.issues?.some((i) => i.message.includes('至多 128 位'))).toBe(true)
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
