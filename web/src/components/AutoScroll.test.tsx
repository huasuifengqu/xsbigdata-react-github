import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { AutoScroll } from './AutoScroll'

/**
 * 无缝滚动容器:双份内容渲染 + 内容不足一屏不滚动。
 * rAF 时序断言脆弱,这里只钉渲染契约与静止语义。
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

  it('内容不足一屏时不产生滚动位移(scrollTop 保持 0)', () => {
    const { container } = render(
      <AutoScroll>
        <div style={{ height: 10 }}>短内容</div>
      </AutoScroll>,
    )
    const viewport = container.firstElementChild as HTMLElement
    expect(viewport.scrollTop).toBe(0)
  })
})
