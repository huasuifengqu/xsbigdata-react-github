import * as v from 'valibot'

import type { PortalUserLevel } from '../api/contracts/enums'

/**
 * 门户用户侧表单 schema(登录/注册/发布供需/项目申报):
 * 字段口径与管理端账号域不同(验证码/主体类型/联系方式),独立文件同置 shared/src/schema。
 * 枚举档位引用生成契约(PortalUserLevel),后端加档编译期即红。
 */

/** 门户登录(loginName + 图形验证码)。 */
export const portalLoginSchema = v.object({
  loginName: v.pipe(v.string(), v.minLength(1, '请输入登录名')),
  password: v.pipe(v.string(), v.minLength(1, '请输入密码')),
  captchaCode: v.pipe(v.string(), v.minLength(1, '请输入验证码')),
})
export type PortalLoginForm = v.InferOutput<typeof portalLoginSchema>

/** 门户注册(主体类型 + 凭据 + 联系方式;确认密码与企业要件由 rawCheck 挂到对应字段)。 */
export const portalRegisterSchema = v.pipe(
  v.object({
    level: v.picklist([
      'Personal',
      'Enterprise',
      'Expert',
    ] as const satisfies readonly PortalUserLevel[]),
    loginName: v.pipe(
      v.string(),
      v.minLength(2, '登录名至少 2 位'),
      v.maxLength(64, '登录名最长 64 位'),
    ),
    password: v.pipe(
      v.string(),
      v.regex(/^(?=.*[A-Za-z])(?=.*\d).{8,}$/, '密码至少 8 位,且同时包含字母和数字'),
    ),
    confirmPassword: v.string(),
    customerName: v.optional(v.pipe(v.string(), v.maxLength(50))),
    mobilePhone: v.pipe(v.string(), v.regex(/^1[3-9]\d{9}$/, '手机号格式不正确')),
    email: v.optional(
      v.union([v.literal(''), v.pipe(v.string(), v.maxLength(100), v.email('邮箱格式不正确'))]),
    ),
    companyName: v.optional(v.string()),
    companyTaxNo: v.optional(v.string()),
    bio: v.optional(v.pipe(v.string(), v.maxLength(1024))),
    captchaCode: v.pipe(v.string(), v.minLength(1, '请输入验证码')),
  }),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return
    const { value } = dataset
    const issueAt = (key: string, message: string) =>
      addIssue({
        message,
        path: [
          {
            type: 'object',
            origin: 'key',
            input: value,
            key,
            value: value[key as keyof typeof value],
          },
        ],
      })
    if (value.password !== value.confirmPassword) issueAt('confirmPassword', '两次输入的密码不一致')
    if (value.level === 'Enterprise' && !value.companyName)
      issueAt('companyName', '企业用户必须填写公司名称')
    if (value.level === 'Enterprise' && !value.companyTaxNo)
      issueAt('companyTaxNo', '企业用户必须填写公司税号')
  }),
)
export type PortalRegisterForm = v.InferOutput<typeof portalRegisterSchema>

/** 发布/编辑供需(标题/描述长度档 + 联系电话格式;联系方式可选)。 */
export const portalSupplySchema = v.object({
  title: v.pipe(v.string(), v.minLength(5, '标题至少 5 字'), v.maxLength(80, '标题最长 80 字')),
  content: v.pipe(
    v.string(),
    v.minLength(10, '描述至少 10 字'),
    v.maxLength(2000, '描述最长 2000 字'),
  ),
  contactName: v.optional(v.pipe(v.string(), v.maxLength(50))),
  contactPhone: v.pipe(
    v.string(),
    v.regex(/^1[3-9]\d{9}$|^0\d{2,3}-?\d{7,8}$/, '联系电话格式不正确'),
  ),
})
export type PortalSupplyForm = v.InferOutput<typeof portalSupplySchema>

/** 项目申报(标题长度档 + 摘要可选)。 */
export const portalApplySchema = v.object({
  title: v.pipe(v.string(), v.minLength(5, '标题至少 5 字'), v.maxLength(100, '标题最长 100 字')),
  digest: v.optional(v.pipe(v.string(), v.maxLength(2000))),
})
export type PortalApplyForm = v.InferOutput<typeof portalApplySchema>
