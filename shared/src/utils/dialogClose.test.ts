import { describe, expect, it } from 'vitest'

import { busyModalClose } from './dialogClose'

/** busy 关闭守卫三键(mask/Esc/右上角);键盘等价激活 util(keyActivator)已随
 * 原生语义元素改造退役(2026-10-13 WebAPI 审查 §3.3)。 */
describe('busyModalClose', () => {
  it('busy 时三关闭通道全锁', () => {
    expect(busyModalClose(true)).toEqual({
      mask: { closable: false },
      keyboard: false,
      closable: false,
    })
  })

  it('非 busy 不干预', () => {
    expect(busyModalClose(false)).toEqual({
      mask: { closable: true },
      keyboard: true,
      closable: true,
    })
  })
})
