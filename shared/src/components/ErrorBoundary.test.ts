// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { ErrorBoundary } from './ErrorBoundary'

/**
 * 全局错误边界:子组件渲染期异常 → 错误 Alert + 刷新按钮兜底;健康子树原样透传。
 * 文件保持 .ts 并以 createElement 接线(shared vitest include 只收 *.test.ts)。
 */

/** 渲染即抛错的子组件(异常源)。 */
function Bomb({ message }: { message: string }): never {
  throw new Error(message)
}

function renderBoundary(node: ReturnType<typeof createElement>) {
  return render(createElement(ErrorBoundary, null, node))
}

describe('ErrorBoundary', () => {
  it('子组件抛错 → 兜底 Alert 带异常文案,并给「刷新页面」出路', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      renderBoundary(createElement(Bomb, { message: '爆炸了' }))
      expect(screen.getByText('页面发生异常:爆炸了')).toBeTruthy()
      expect(screen.getByRole('button', { name: '刷新页面' })).toBeTruthy()
    } finally {
      spy.mockRestore()
    }
  })

  it('异常无 message 时兜底文案给「未知错误」', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      function SilentBomb(): never {
        throw new Error()
      }
      renderBoundary(createElement(SilentBomb))
      expect(screen.getByText('页面发生异常:未知错误')).toBeTruthy()
    } finally {
      spy.mockRestore()
    }
  })

  it('健康子树原样透传(不触发兜底)', () => {
    renderBoundary(createElement('div', null, '健康内容'))
    expect(screen.getByText('健康内容')).toBeTruthy()
  })
})
