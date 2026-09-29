import type { KeyboardEvent } from 'react'

/**
 * div/img 承载点击交互时的键盘等价激活(Enter/Space):
 * 配合 role="button" tabIndex={0} 使用,满足 jsx-a11y/click-events-have-key-events。
 */
export function keyActivator(onActivate: () => void) {
  return (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onActivate()
    }
  }
}
