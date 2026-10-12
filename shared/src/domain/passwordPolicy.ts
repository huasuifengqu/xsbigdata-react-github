/**
 * 口令策略回退文案单点(双端共用):web/portal 两处 PasswordPolicyHint 的策略端点
 * 拉取失败兜底,原两端各一份常量已收敛于此。
 * 文案与服务端 PasswordPolicy.Describe()(server/XsBigData.Api/Infrastructure/
 * PasswordPolicy.cs)逐字同文——文案改版须两处同步:本常量 / 服务端 Describe;
 * 关键片段对账锚点见 passwordPolicy.test.ts。
 */

/** 回退常量:与服务端 PasswordPolicy.Describe() 同文(勿改写措辞)。 */
export const PASSWORD_POLICY_HINT_FALLBACK =
  '密码长度需为 15-128 位(仅限英文大小写字母、数字与半角特殊字符,不得使用汉字等非 ASCII 字符),' +
  '且必须同时包含大写字母、小写字母、数字和特殊字符;' +
  '不得包含常见弱口令词、键盘图案、顺序/重复字符或管理员配置的单位缩写等违禁词。'
