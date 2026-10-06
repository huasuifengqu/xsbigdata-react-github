import { safeParse } from 'valibot'
import { describe, expect, it } from 'vitest'

import { adminChangePwdSchema, adminLoginSchema } from './auth'

/**
 * 管理端账号表单 schema(密码方案批次 4):前端强度正则退役,强度由服务端
 * PasswordPolicy 权威校验——这里钉结构闸(非空/长度上限 128/一致性 rawCheck);
 * 策略说明经策略端点下发,组件层测试见 web PasswordPolicyHint。
 */
describe('adminChangePwdSchema', () => {
  it('合法三件套通过(强度不再前置拦截,短口令也放行直达服务端)', () => {
    expect(
      safeParse(adminChangePwdSchema, {
        oldPassword: 'Old1',
        password: 'Harvest#Xishan2026',
        confirm: 'Harvest#Xishan2026',
      }).success,
    ).toBe(true)
    expect(
      safeParse(adminChangePwdSchema, { oldPassword: 'x', password: 'y', confirm: 'y' }).success,
    ).toBe(true)
  })

  it('两次输入不一致 → confirm 字段报"两次输入的密码不一致"', () => {
    const result = safeParse(adminChangePwdSchema, {
      oldPassword: 'Old1',
      password: 'Harvest#Xishan2026',
      confirm: 'Harvest#Xishan2027',
    })
    expect(result.success).toBe(false)
    expect(result.issues.some((i) => i.message.includes('两次输入的密码不一致'))).toBe(true)
  })

  it('新密码 129 位 → 超长文案(与服务端 MaxLength 对齐的提前拦)', () => {
    const long = 'a'.repeat(129)
    const result = safeParse(adminChangePwdSchema, {
      oldPassword: 'Old1',
      password: long,
      confirm: long,
    })
    expect(result.success).toBe(false)
    expect(result.issues.some((i) => i.message.includes('至多 128 位'))).toBe(true)
  })

  it('原密码/新密码/确认占位必填', () => {
    const base = {
      oldPassword: 'Old1',
      password: 'Harvest#Xishan2026',
      confirm: 'Harvest#Xishan2026',
    }
    const emptyOld = safeParse(adminChangePwdSchema, { ...base, oldPassword: '' })
    expect(emptyOld.success).toBe(false)
    expect(emptyOld.issues.some((i) => i.message.includes('原密码'))).toBe(true)

    const emptyPwd = safeParse(adminChangePwdSchema, { ...base, password: '' })
    expect(emptyPwd.success).toBe(false)
    expect(emptyPwd.issues.some((i) => i.message.includes('新密码'))).toBe(true)

    const emptyConfirm = safeParse(adminChangePwdSchema, { ...base, confirm: '' })
    expect(emptyConfirm.success).toBe(false)
    expect(emptyConfirm.issues.some((i) => i.message.includes('再次输入新密码'))).toBe(true)
  })
})

describe('adminLoginSchema', () => {
  it('占位必填(不 trim:空格算填过,nkyoa 同款裁定)', () => {
    expect(safeParse(adminLoginSchema, { username: 'admin', password: '   ' }).success).toBe(true)
    expect(safeParse(adminLoginSchema, { username: '', password: 'x' }).success).toBe(false)
  })
})
