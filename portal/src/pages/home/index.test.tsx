import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearXsrfCookie, envelopeOk, stubFetch } from '../../test/http-stub'
import { ARTICLE_ITEM, PUBLICITY_ITEM, SUPPLY_ITEM, paged } from '../../test/payloads'
import { renderPage } from '../../test/ui'

import { HomePage } from './index'

/**
 * 首页判据(首屏聚合取数编排 + 空态):
 * - 统计条只渲染后端下发的已知键(未知键隐藏);
 * - 资讯/政策双栏各自取数(policy 空档给「暂无内容」);
 * - 申报中心双页签切换 = scope active/all 两档取数;
 * - 供需对接行直达详情链接。
 * fetch 全程桩替,零真实网络。
 */

function stubHomeRoutes(overrides: Partial<Record<string, unknown>> = {}) {
  return stubFetch([
    {
      method: 'GET',
      url: '/api/portal/statistics/summary',
      respond: () => envelopeOk(overrides.stats ?? { users: 5, policies: 6, projects: 7 }),
    },
    {
      method: 'GET',
      url: '/api/portal/articles?page=1&pageSize=8&category=news',
      respond: () => envelopeOk(overrides.news ?? paged([ARTICLE_ITEM], 1)),
    },
    {
      method: 'GET',
      url: '/api/portal/articles?page=1&pageSize=8&category=policy',
      respond: () => envelopeOk(overrides.policy ?? paged([], 0)),
    },
    {
      method: 'GET',
      url: '/api/portal/projects?page=1&pageSize=5&scope=active',
      respond: () => envelopeOk(overrides.active ?? paged([PUBLICITY_ITEM], 1)),
    },
    {
      method: 'GET',
      url: '/api/portal/projects?page=1&pageSize=5&scope=all',
      respond: () =>
        envelopeOk(
          overrides.all ?? paged([{ ...PUBLICITY_ITEM, id: 20, title: '公示事项标题' }], 1),
        ),
    },
    {
      method: 'GET',
      url: '/api/portal/supply-demands?page=1&pageSize=5',
      respond: () => envelopeOk(overrides.supply ?? paged([SUPPLY_ITEM], 1)),
    },
  ])
}

beforeEach(() => {
  clearXsrfCookie()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('首页(HomePage)', () => {
  it('首屏聚合:统计条只出已知键,资讯/政策/申报/供需四路取数齐上', async () => {
    const mock = stubHomeRoutes({ stats: { users: 5, policies: 6, projects: 7, mystery: 9 } })
    renderPage(<HomePage />)

    expect(await screen.findByText('5')).toBeTruthy()
    expect(screen.getByText('注册用户')).toBeTruthy()
    expect(screen.getByText('惠企政策')).toBeTruthy()
    expect(screen.getByText('申报事项')).toBeTruthy()
    expect(screen.queryByText('9')).toBeNull()

    expect(await screen.findByText('资讯文章标题')).toBeTruthy()
    expect(screen.getByText('项目公示标题')).toBeTruthy()
    expect(screen.getByText('土地流转供需')).toBeTruthy()

    const urls = mock.mock.calls.map((c) => String(c[0]))
    expect(urls).toContain('/api/portal/articles?page=1&pageSize=8&category=policy')
    expect(urls).toContain('/api/portal/projects?page=1&pageSize=5&scope=active')
    expect(urls).toContain('/api/portal/projects?page=1&pageSize=5&scope=all')
    expect(urls).toContain('/api/portal/supply-demands?page=1&pageSize=5')
  })

  it('政策空档给「暂无内容」占位', async () => {
    stubHomeRoutes()
    renderPage(<HomePage />)

    // 资讯栏数据到位后再断言政策栏占位(取数期两栏显示「加载中…」,空态由 findBy 轮询兜住时序)
    expect(await screen.findByText('资讯文章标题')).toBeTruthy()
    expect(await screen.findByText('暂无内容')).toBeTruthy()
  })

  it('申报中心页签切换:公示(全部)档取 scope=all 数据', async () => {
    stubHomeRoutes()
    renderPage(<HomePage />)

    expect(await screen.findByText('项目公示标题')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /项目公示/ }))
    expect(await screen.findByText('公示事项标题')).toBeTruthy()
  })

  it('供需对接行直达详情', async () => {
    stubHomeRoutes()
    renderPage(<HomePage />)

    const link = (await screen.findByText('土地流转供需')).closest('a') as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe('/supply/3')
  })

  it('全部空档:栏目与统计条都给空态呈现', async () => {
    stubHomeRoutes({
      stats: {},
      news: paged([], 0),
      policy: paged([], 0),
      active: paged([], 0),
      all: paged([], 0),
      supply: paged([], 0),
    })
    renderPage(<HomePage />)

    expect(await screen.findByText('资讯动态')).toBeTruthy()
    await waitFor(() => expect(screen.getAllByText('暂无内容')).toHaveLength(2))
    expect(screen.queryByText('注册用户')).toBeNull()
    expect(screen.queryByText('项目公示标题')).toBeNull()
  })
})
