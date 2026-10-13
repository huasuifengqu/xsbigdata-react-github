import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { AutoScroll } from './AutoScroll'

/**
 * 无缝滚动容器:双份内容渲染 + 内容不足一屏不挂动画(静止)。
 * 滚动已 CSS 化(jsdom 不跑动画/ResizeObserver 为桩),这里只钉渲染契约与静止语义。
 */

describe('AutoScroll', () => {
  it('内容渲染两份(无缝循环的双拷贝结构)', () => {
    const { container } = render(
      <AutoScroll>
        <div>告警条目</div>
      </AutoScroll>,
    )
    expect(container.querySelectorAll('div').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('告警条目')).toHaveLength(2)
  })

  it('内容不足一屏时不挂滚动动画类(scrollTop 保持 0,不空转)', () => {
    const { container } = render(
      <AutoScroll>
        <div style={{ height: 10 }}>短内容</div>
      </AutoScroll>,
    )
    const viewport = container.firstElementChild as HTMLElement
    const content = viewport.firstElementChild as HTMLElement
    // jsdom 无布局:内容高度恒 0,恒判"不足一屏"→ 动画类不挂
    expect(content.classList.contains('auto-scroll-content--rolling')).toBe(false)
    expect(viewport.scrollTop).toBe(0)
  })
})
