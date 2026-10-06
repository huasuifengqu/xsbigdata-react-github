import { safeParse } from 'valibot'
import { describe, expect, it } from 'vitest'

import { adminChangePwdSchema, adminLoginSchema, passwordStrength } from './auth'

/**
 * 管理端账号表单 schema:强度正则与服务端 PasswordPolicy 同口径(B6,≥10 位+字母数字;
 * 黑名单在服务端判);改密一致性与 setup 同款 rawCheck 钉死。
 */
describe('passwordStrength', () => {
  it.each(['Harvest#Xishan2026', 'a1b2c3d4e5', 'Orchard#Plough2026'])('达标:%s', (value) => {
    expect(passwordStrength.test(value)).toBe(true)
  })

  it.each(['Abcdef12', '1234567890', 'abcdefghij', 'short1a'])('不达标:%s', (value) => {
    expect(passwordStrength.test(value)).toBe(false)
  })
})

describe('adminChangePwdSchema', () => {
  it('合法三件套通过', () => {
    expect(
      safeParse(adminChangePwdSchema, {
        oldPassword: 'Old1',
        password: 'Harvest#Xishan2026',
        confirm: 'Harvest#Xishan2026',
      }).success,
    ).toBe(true)
  })

  it('两次输入不一致 → confirm 字段报"两次输入的密码不一致"', () => {
    const result = safeParse(adminChangePwdSchema, {
      oldPassword: 'Old1',
      password: 'Harvest#Xishan2026',
      confirm: 'Abcdef1235',
    })
    expect(result.success).toBe(false)
    expect(result.issues.some((i) => i.message.includes('两次输入的密码不一致'))).toBe(true)
  })

  it('新密码强度不足 → 强度文案', () => {
    const result = safeParse(adminChangePwdSchema, {
      oldPassword: 'Old1',
      password: 'Abcdef12',
      confirm: 'Abcdef12',
    })
    expect(result.success).toBe(false)
    expect(result.issues.some((i) => i.message.includes('至少 10 位'))).toBe(true)
  })

  it('原密码占位必填', () => {
    const result = safeParse(adminChangePwdSchema, {
      oldPassword: '',
      password: 'Harvest#Xishan2026',
      confirm: 'Harvest#Xishan2026',
    })
    expect(result.success).toBe(false)
    expect(result.issues.some((i) => i.message.includes('原密码'))).toBe(true)
  })
})

describe('adminLoginSchema', () => {
  it('占位必填(不 trim:空格算填过,nkyoa 同款裁定)', () => {
    expect(safeParse(adminLoginSchema, { username: 'admin', password: '   ' }).success).toBe(true)
    expect(safeParse(adminLoginSchema, { username: '', password: 'x' }).success).toBe(false)
  })
})
