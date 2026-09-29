// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { LazySuspense, RouteError, Splash } from './routePrimitives'

/**
 * 路由原语(双端共用):探测期整屏等待、懒加载 Suspense、路由级错误兜底——
 * chunk 加载失败(版本更新场景)给"系统已更新,正在刷新"出路,其余错误透出原文案。
 */

describe('Splash / LazySuspense', () => {
  it('Splash 渲染整屏大号 Spin', () => {
    const { container } = render(createElement(Splash))
    expect(container.querySelector('.ant-spin-lg')).not.toBeNull()
  })

  it('LazySuspense 直通健康子内容', () => {
    render(createElement(LazySuspense, null, createElement('div', null, '懒加载内容')))
    expect(screen.getByText('懒加载内容')).toBeTruthy()
  })

  it('子内容悬挂期落到 Splash 兜底', () => {
    const pending = new Promise<void>(() => {})
    function Waiter(): never {
      throw pending
    }
    const { container } = render(createElement(LazySuspense, null, createElement(Waiter)))
    expect(container.querySelector('.ant-spin-lg')).not.toBeNull()
    expect(screen.queryByText('懒加载内容')).toBeNull()
  })
})

describe('RouteError', () => {
  const renderWithThrown = (thrown: unknown) => {
    const router = createMemoryRouter([
      {
        path: '/',
        element: createElement('div', null, '正常页'),
        errorElement: createElement(RouteError),
        loader: () => {
          throw thrown
        },
      },
    ])
    return render(createElement(RouterProvider, { router }))
  }

  it('Error 对象:透出原始 message', async () => {
    renderWithThrown(new Error('业务炸了'))
    expect(await screen.findByText('页面加载失败:业务炸了')).toBeTruthy()
  })

  it('字符串错误:原样透出', async () => {
    renderWithThrown('维护中')
    expect(await screen.findByText('页面加载失败:维护中')).toBeTruthy()
  })

  it('chunk 加载失败(版本更新)→ 自愈文案 + 刷新等待', async () => {
    const { container } = renderWithThrown(new Error('Importing a module script failed'))
    expect(await screen.findByText('系统已更新,正在刷新页面…')).toBeTruthy()
    expect(container.querySelector('.ant-spin-lg')).not.toBeNull()
  })

  it('非 Error/字符串的错误对象 → 落兜底文案,不透内部细节', async () => {
    renderWithThrown({ status: 404 })
    expect(await screen.findByText('页面加载失败:页面加载失败')).toBeTruthy()
  })
})
