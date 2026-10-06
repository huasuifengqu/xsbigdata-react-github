import { describe, expect, it, vi } from 'vitest'

import { keyActivator } from './a11y'
import { busyModalClose } from './dialogClose'

/** busy 关闭守卫三键(mask/Esc/右上角)与键盘等价激活(jsx-a11y 配套)。 */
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

describe('keyActivator', () => {
  const makeEvent = (key: string) => ({ key, preventDefault: vi.fn() })

  it('Enter/Space 触发激活并阻止默认行为', () => {
    for (const key of ['Enter', ' ']) {
      const activate = vi.fn()
      const event = makeEvent(key)
      keyActivator(activate)(event as Parameters<ReturnType<typeof keyActivator>>[0])
      expect(activate).toHaveBeenCalledOnce()
      expect(event.preventDefault).toHaveBeenCalledOnce()
    }
  })

  it('其他键不触发', () => {
    const activate = vi.fn()
    keyActivator(activate)(makeEvent('Escape') as Parameters<ReturnType<typeof keyActivator>>[0])
    expect(activate).not.toHaveBeenCalled()
  })
})
