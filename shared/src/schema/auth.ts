import * as v from 'valibot'

/**
 * 管理端账号表单 schema(web 独有域,双端共置一处便于同类对拍):
 * 登录、首次初始化、重置密码。文案即错误提示,rhf 经 valibotResolver 消费。
 * 不 trim:'   ' 算"填过",穿过前端直达服务端强度判定(nkyoa 同款裁定)。
 *
 * 密码方案批次 4(2026-10-06 决策 12):前端强度正则整体退役——15 位四类字符、
 * ASCII 白名单、三层黑名单、自定义违禁词、「不含登录账号/不与旧密码相同」全部
 * 由服务端 PasswordPolicy 权威校验,前端只留非空/长度上限/一致性三道结构闸,
 * 策略说明经策略端点下发实时提示(web PasswordPolicyHint / portal 同款)。
 * 长度上限 128 与服务端 MaxLength 对齐:超长口令会被服务端打回,提前拦省一次往返。
 */

/** 管理端登录(web LoginPage):占位即必填,强度不在前端拦。 */
export const adminLoginSchema = v.object({
  username: v.pipe(v.string(), v.minLength(1, '请输入用户名')),
  password: v.pipe(v.string(), v.minLength(1, '请输入密码')),
})
export type AdminLoginForm = v.InferOutput<typeof adminLoginSchema>

/** 首次初始化(setup):两次输入一致由 rawCheck 挂到 confirm 字段渲染。 */
export const adminSetupSchema = v.pipe(
  v.object({
    password: v.pipe(v.string(), v.minLength(1, '请输入密码'), v.maxLength(128, '密码至多 128 位')),
    confirm: v.pipe(
      v.string(),
      v.minLength(1, '请再次输入密码'),
      v.maxLength(128, '密码至多 128 位'),
    ),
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

/** 重置密码(web 用户管理):强度全交服务端权威校验,前端只拦空值与超长。 */
export const adminResetPwdSchema = v.object({
  password: v.pipe(v.string(), v.minLength(1, '请输入密码'), v.maxLength(128, '密码至多 128 位')),
})
export type AdminResetPwdForm = v.InferOutput<typeof adminResetPwdSchema>

/** 自助改密(web 顶栏):旧密码占位必填,一致性与 setup 同款 rawCheck。 */
export const adminChangePwdSchema = v.pipe(
  v.object({
    oldPassword: v.pipe(
      v.string(),
      v.minLength(1, '请输入原密码'),
      v.maxLength(128, '密码至多 128 位'),
    ),
    password: v.pipe(
      v.string(),
      v.minLength(1, '请输入新密码'),
      v.maxLength(128, '密码至多 128 位'),
    ),
    confirm: v.pipe(
      v.string(),
      v.minLength(1, '请再次输入新密码'),
      v.maxLength(128, '密码至多 128 位'),
    ),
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
