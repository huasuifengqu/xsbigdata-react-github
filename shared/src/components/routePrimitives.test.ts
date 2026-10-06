// @vitest-environment jsdom
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { createElement, type ReactElement } from 'react'
import { describe, expect, it } from 'vitest'

import { LazySuspense, RouteError, Splash } from './routePrimitives'

/**
 * 路由原语(双端共用):探测期整屏等待、懒加载 Suspense、路由级错误兜底——
 * chunk 加载失败(版本更新场景)给"系统已更新,正在刷新"出路,其余错误透出原文案。
 * RouteError 的真实承接路径:渲染期抛错由路由树 errorComponent 就地捕获,error 经
 * props 注入(TanStack 的 errorComponent 形态,1.170.41 无 useRouteError hook)。
 */

/** 渲染期抛错的路线:触发路由树 errorComponent(nkyoa guards.test 同款真实抛错形态)。 */
function renderWithThrown(thrown: unknown) {
  const root = createRootRoute({ errorComponent: RouteError })
  const Thrower = (): ReactElement => {
    throw thrown
  }
  const boom = createRoute({ getParentRoute: () => root, path: '/boom', component: Thrower })
  const router = createRouter({
    routeTree: root.addChildren([boom]),
    history: createMemoryHistory({ initialEntries: ['/boom'] }),
  })
  return render(createElement(RouterProvider, { router }))
}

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
