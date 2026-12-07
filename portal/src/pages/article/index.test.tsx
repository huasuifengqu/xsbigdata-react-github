import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearXsrfCookie, envelopeOk, stubFetch, type FetchMock } from '../../test/http-stub'
import { ARTICLE_DETAIL, ARTICLE_ITEM, paged } from '../../test/payloads'
import { renderPage } from '../../test/ui'
import { ArticleDetailView, ArticleListView } from './index'

/**
 * 资讯/政策页面族判据:
 * - 列表按 path 区分栏目(/news↔/policy 共用实例)并分页;
 * - 详情取数后 contentHtml 经 .article-content 注入渲染(全站唯一 dangerouslySetInnerHTML 点);
 * - 非法 id 落「内容不存在或已下线」且不发请求。
 * fetch 全程桩替,零真实网络。
 */

function stubArticleRoutes() {
  return stubFetch([
    {
      method: 'GET',
      url: '/api/portal/articles?page=1&pageSize=15&category=news',
      respond: () => envelopeOk(paged([ARTICLE_ITEM], 16)),
    },
    {
      method: 'GET',
      url: '/api/portal/articles?page=2&pageSize=15&category=news',
      respond: () => envelopeOk(paged([{ ...ARTICLE_ITEM, id: 9, title: '第二页文章' }], 16)),
    },
    {
      method: 'GET',
      url: '/api/portal/articles?page=1&pageSize=15&category=policy',
      respond: () => envelopeOk(paged([], 0)),
    },
    {
      method: 'GET',
      url: '/api/portal/articles/5',
      respond: () => envelopeOk(ARTICLE_DETAIL),
    },
  ])
}

beforeEach(() => {
  clearXsrfCookie()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('资讯/政策列表(ArticleListView)', () => {
  it('资讯栏目:标题、条目直达详情链接与翻页取数', async () => {
    const mock: FetchMock = stubArticleRoutes()
    renderPage(<ArticleListView />, { entry: '/news' })

    expect(await screen.findByText('资讯动态')).toBeTruthy()
    const link = (await screen.findByText('· 资讯文章标题')).closest('a') as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe('/article/1')
    expect(screen.getByText('2026-01-01')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '页 2' }))
    expect(await screen.findByText('· 第二页文章')).toBeTruthy()
    expect(
      mock.mock.calls.some(
        (c) => String(c[0]) === '/api/portal/articles?page=2&pageSize=15&category=news',
      ),
    ).toBe(true)
  })

  it('/policy 路径复用同一实例:标题换政策服务,空档给占位', async () => {
    const mock = stubArticleRoutes()
    renderPage(<ArticleListView />, { entry: '/policy' })

    expect(await screen.findByText('政策服务')).toBeTruthy()
    expect(await screen.findByText('暂无内容')).toBeTruthy()
    expect(
      mock.mock.calls.some(
        (c) => String(c[0]) === '/api/portal/articles?page=1&pageSize=15&category=policy',
      ),
    ).toBe(true)
  })
})

describe('文章详情(ArticleDetailView)', () => {
  it('详情取数:标题/来源/日期与 contentHtml 注入点', async () => {
    stubArticleRoutes()
    const view = renderPage(<ArticleDetailView id="5" />)

    expect(await screen.findByText('文章详情标题')).toBeTruthy()
    expect(screen.getByText('2026-01-01 · 来源:锡山发布')).toBeTruthy()
    const content = view.container.querySelector('.article-content')
    expect(content?.innerHTML).toBe('<p>正文段落</p>')
  })

  it('非法 id:落「内容不存在或已下线」,不发详情请求', async () => {
    const mock = stubArticleRoutes()
    renderPage(<ArticleDetailView id="abc" />)

    expect(await screen.findByText('内容不存在或已下线')).toBeTruthy()
    expect(screen.getByText('返回首页')).toBeTruthy()
    expect(mock.mock.calls).toHaveLength(0)
  })
})
