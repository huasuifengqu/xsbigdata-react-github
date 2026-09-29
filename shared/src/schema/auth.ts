import * as v from 'valibot'

/**
 * 管理端账号表单 schema(web 独有域,双端共置一处便于同类对拍):
 * 登录、首次初始化、重置密码。文案即错误提示,rhf 经 valibotResolver 消费。
 * 不 trim:'   ' 算"填过",穿过前端直达服务端强度判定(nkyoa 同款裁定)。
 */

/** 服务端 PasswordPolicy 同口径(2026-09-28 B6:≥10 位 + 字母数字 + 常见弱口令黑名单在服务端)。 */
export const passwordStrength = /(?=.*[A-Za-z])(?=.*\d).{10,}/

/** 管理端登录(web LoginPage):占位即必填,强度不在前端拦。 */
export const adminLoginSchema = v.object({
  username: v.pipe(v.string(), v.minLength(1, '请输入用户名')),
  password: v.pipe(v.string(), v.minLength(1, '请输入密码')),
})
export type AdminLoginForm = v.InferOutput<typeof adminLoginSchema>

/** 首次初始化(setup):两次输入一致由 rawCheck 挂到 confirm 字段渲染。 */
export const adminSetupSchema = v.pipe(
  v.object({
    password: v.pipe(v.string(), v.minLength(10, '密码至少 10 位')),
    confirm: v.pipe(v.string(), v.minLength(10, '请再次输入密码')),
  }),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return
    if (dataset.value.password !== dataset.value.confirm) {
      addIssue({
        message: '两次输入的密码不一致',
        path: [
          {
            type: 'object',
            origin: 'key',
            input: dataset.value,
            key: 'confirm',
            value: dataset.value.confirm,
          },
        ],
      })
    }
  }),
)
export type AdminSetupForm = v.InferOutput<typeof adminSetupSchema>

/** 重置密码(web 用户管理):与服务端同口径的字母+数字强度。 */
export const adminResetPwdSchema = v.object({
  password: v.pipe(v.string(), v.regex(passwordStrength, '密码至少 10 位,且同时包含字母和数字')),
})
export type AdminResetPwdForm = v.InferOutput<typeof adminResetPwdSchema>

/** 自助改密(web 顶栏):旧密码占位必填,新密码强度同服务端,一致性与 setup 同款 rawCheck。 */
export const adminChangePwdSchema = v.pipe(
  v.object({
    oldPassword: v.pipe(v.string(), v.minLength(1, '请输入原密码')),
    password: v.pipe(v.string(), v.regex(passwordStrength, '密码至少 10 位,且同时包含字母和数字')),
    confirm: v.pipe(v.string(), v.minLength(1, '请再次输入新密码')),
  }),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return
    if (dataset.value.password !== dataset.value.confirm) {
      addIssue({
        message: '两次输入的密码不一致',
        path: [
          {
            type: 'object',
            origin: 'key',
            input: dataset.value,
            key: 'confirm',
            value: dataset.value.confirm,
          },
        ],
      })
    }
  }),
)
export type AdminChangePwdForm = v.InferOutput<typeof adminChangePwdSchema>
