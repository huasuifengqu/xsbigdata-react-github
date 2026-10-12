import { describe, expect, it } from 'vitest'

import { PASSWORD_POLICY_HINT_FALLBACK } from './passwordPolicy'

/** 回退文案与服务端 PasswordPolicy.Describe() 的同文对账锚点:
 * 策略口径(长度区间/四类字符/违禁词)三片段在文案中,文案改版漏同步在此当场暴露。 */
describe('PASSWORD_POLICY_HINT_FALLBACK', () => {
  it('长度区间与 ASCII 白名单口径在文案中', () => {
    expect(PASSWORD_POLICY_HINT_FALLBACK).toContain('密码长度需为 15-128 位')
    expect(PASSWORD_POLICY_HINT_FALLBACK).toContain('不得使用汉字等非 ASCII 字符')
  })

  it('四类字符要求与违禁词口径在文案中', () => {
    expect(PASSWORD_POLICY_HINT_FALLBACK).toContain('大写字母、小写字母、数字和特殊字符')
    expect(PASSWORD_POLICY_HINT_FALLBACK).toContain('违禁词')
  })
})
