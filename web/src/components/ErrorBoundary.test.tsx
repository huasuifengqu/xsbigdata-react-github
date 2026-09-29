import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ErrorBoundary } from './ErrorBoundary'

/**
 * 全局错误边界(实现单点在 @shared/components/ErrorBoundary,R5-2):
 * 子组件渲染期异常 → Alert 兜底 + 刷新按钮;正常子树原样透传。
 * console.error 由边界自身打印,测试中静音避免噪音。
 */

function Bomb({ message }: { message: string }): never {
  throw new Error(message)
}

describe('ErrorBoundary', () => {
  it('子组件抛错 → 错误 Alert + 刷新按钮,不向外传播白屏', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      render(
        <ErrorBoundary>
          <Bomb message="爆炸了" />
        </ErrorBoundary>,
      )
      expect(screen.getByText('页面发生异常:爆炸了')).toBeTruthy()
      expect(screen.getByRole('button', { name: '刷新页面' })).toBeTruthy()
    } finally {
      spy.mockRestore()
    }
  })

  it('正常子树原样透传', () => {
    render(
      <ErrorBoundary>
        <div>健康内容</div>
      </ErrorBoundary>,
    )
    expect(screen.getByText('健康内容')).toBeTruthy()
  })
})
