import { safeParse } from 'valibot'
import { describe, expect, it } from 'vitest'

import {
  portalApplySchema,
  portalLoginSchema,
  portalRegisterSchema,
  portalSupplySchema,
} from './portal'

/**
 * 门户用户侧表单 schema(登录/注册/发布供需/项目申报):
 * 占位必填、密码/手机号/邮箱档位、rawCheck 挂字段的一致性与企业要件判定。
 */

/** 合法的企业注册底稿(各用例按需覆写/删减)。 */
const validRegister = {
  level: 'Enterprise',
  loginName: 'acmecorp',
  password: 'Abcdef12',
  confirmPassword: 'Abcdef12',
  mobilePhone: '13812345678',
  captchaCode: '1234',
  companyName: '某某科技有限公司',
  companyTaxNo: '91310000MA1K1234XX',
}

/** 在底稿上删减/覆写字段的小工具(按 rest 解构摘 key,免 delete 的类型放宽)。 */
const without = <T extends object>(base: T, key: keyof T): Omit<T, typeof key> => {
  const { [key]: _removed, ...rest } = base
  return rest
}

describe('portalLoginSchema', () => {
  it('登录名/密码占位齐备即通过(人机验证由 ALTCHA 控件承载,不进表单)', () => {
    expect(safeParse(portalLoginSchema, { loginName: 'portal', password: 'p' }).success).toBe(true)
  })

  it('两占位各自的必填文案', () => {
    const issues = (value: Record<string, string>) =>
      safeParse(portalLoginSchema, value).issues?.map((i) => i.message) ?? []
    expect(issues({ loginName: '', password: 'p' })).toContain('请输入登录名')
    expect(issues({ loginName: 'portal', password: '' })).toContain('请输入密码')
  })
})

describe('portalRegisterSchema', () => {
  it('企业用户完整资料通过', () => {
    expect(safeParse(portalRegisterSchema, validRegister).success).toBe(true)
  })

  it('个人用户无需企业要件', () => {
    const personal = without(without(validRegister, 'companyName'), 'companyTaxNo')
    expect(safeParse(portalRegisterSchema, { ...personal, level: 'Personal' }).success).toBe(true)
  })

  it('两次密码不一致 → 挂到 confirmPassword 报一致性文案', () => {
    const result = safeParse(portalRegisterSchema, {
      ...validRegister,
      confirmPassword: 'Abcdef13',
    })
    expect(result.success).toBe(false)
    expect(result.issues?.some((i) => i.message.includes('两次输入的密码不一致'))).toBe(true)
  })

  it('企业缺公司名称/税号分别挂字段报要件文案', () => {
    const noName = safeParse(portalRegisterSchema, without(validRegister, 'companyName'))
    expect(noName.issues?.some((i) => i.message.includes('企业用户必须填写公司名称'))).toBe(true)

    const noTax = safeParse(portalRegisterSchema, without(validRegister, 'companyTaxNo'))
    expect(noTax.issues?.some((i) => i.message.includes('企业用户必须填写公司税号'))).toBe(true)
  })

  it('密码强度不前置拦截(服务端权威):弱口令过 schema,只拦空值与 128 超长', () => {
    // 底稿密码 Abcdef12(8 位)即弱口令仍通过——前端不做强度拦截,短口令由服务端打回
    expect(safeParse(portalRegisterSchema, validRegister).success).toBe(true)

    const empty = safeParse(portalRegisterSchema, {
      ...validRegister,
      password: '',
      confirmPassword: '',
    })
    expect(empty.issues?.some((i) => i.message.includes('请输入密码'))).toBe(true)

    const tooLong = safeParse(portalRegisterSchema, {
      ...validRegister,
      password: `Aa1!${'x'.repeat(125)}`,
      confirmPassword: `Aa1!${'x'.repeat(125)}`,
    })
    expect(tooLong.issues?.some((i) => i.message.includes('密码至多 128 位'))).toBe(true)
  })

  it('手机号 1[3-9] 档位之外不通过', () => {
    const result = safeParse(portalRegisterSchema, { ...validRegister, mobilePhone: '12345678901' })
    expect(result.issues?.some((i) => i.message.includes('手机号格式不正确'))).toBe(true)
  })

  it('邮箱可选:空串通过,非法档位报格式文案', () => {
    expect(safeParse(portalRegisterSchema, { ...validRegister, email: '' }).success).toBe(true)
    expect(
      safeParse(portalRegisterSchema, { ...validRegister, email: 'user@example.com' }).success,
    ).toBe(true)
    const bad = safeParse(portalRegisterSchema, { ...validRegister, email: 'not-an-email' })
    expect(bad.issues?.some((i) => i.message.includes('邮箱格式不正确'))).toBe(true)
  })

  it('登录名 2-64 位档位', () => {
    const short = safeParse(portalRegisterSchema, { ...validRegister, loginName: 'a' })
    expect(short.issues?.some((i) => i.message.includes('登录名至少 2 位'))).toBe(true)
    const long = safeParse(portalRegisterSchema, { ...validRegister, loginName: 'a'.repeat(65) })
    expect(long.issues?.some((i) => i.message.includes('登录名最长 64 位'))).toBe(true)
  })

  it('字段类型漂移致未定型 → rawCheck 早退,只报基础问题不叠加要件判定', () => {
    const result = safeParse(portalRegisterSchema, {
      ...validRegister,
      loginName: 42,
      level: 'Enterprise',
      companyName: null,
    })
    expect(result.success).toBe(false)
    expect(result.issues?.some((i) => i.message.includes('企业用户必须填写公司名称'))).toBe(false)
    expect(result.issues?.some((i) => i.message.includes('两次输入的密码不一致'))).toBe(false)
  })
})

describe('portalSupplySchema', () => {
  const validSupply = {
    title: '优质稻种转让',
    content: '去年剩余的优质稻种,保存完好,量大从优。',
    contactPhone: '13812345678',
  }

  it('手机号/座机两种联系电话档位均通过', () => {
    expect(safeParse(portalSupplySchema, validSupply).success).toBe(true)
    expect(
      safeParse(portalSupplySchema, { ...validSupply, contactPhone: '021-65552345' }).success,
    ).toBe(true)
  })

  it('标题与描述的长度下限', () => {
    const shortTitle = safeParse(portalSupplySchema, { ...validSupply, title: '太短' })
    expect(shortTitle.issues?.some((i) => i.message.includes('标题至少 5 字'))).toBe(true)

    const shortContent = safeParse(portalSupplySchema, { ...validSupply, content: '太短了' })
    expect(shortContent.issues?.some((i) => i.message.includes('描述至少 10 字'))).toBe(true)
  })

  it('联系电话档位之外不通过', () => {
    const result = safeParse(portalSupplySchema, { ...validSupply, contactPhone: '1234' })
    expect(result.issues?.some((i) => i.message.includes('联系电话格式不正确'))).toBe(true)
  })
})

describe('portalApplySchema', () => {
  it('摘要有无皆可通过', () => {
    expect(safeParse(portalApplySchema, { title: '高标准农田改造申报' }).success).toBe(true)
    expect(
      safeParse(portalApplySchema, { title: '高标准农田改造申报', digest: '项目摘要' }).success,
    ).toBe(true)
  })

  it('标题长度下限', () => {
    const result = safeParse(portalApplySchema, { title: '短' })
    expect(result.issues?.some((i) => i.message.includes('标题至少 5 字'))).toBe(true)
  })
})
