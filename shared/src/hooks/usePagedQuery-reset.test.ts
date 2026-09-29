// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { usePagedQuery } from './usePagedQuery'

/**
 * usePagedQuery 状态机补臂(既有 hooks.test.ts 钉主路径,这里钉:
 * 无参 commit 以当前草稿提交、reset 回初值回第 1 页、取数为 null 的空档兜底)。
 */

type Row = { id: number }
type Filters = { keyword?: string }

function withClient(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return createElement(QueryClientProvider, { client }, children)
}

const setup = (fetchImpl: (q: { page: number; pageSize: number } & Filters) => Promise<unknown>) =>
  renderHook(
    () =>
      usePagedQuery<Row, Filters>({
        queryKey: ['t'],
        initialFilters: {},
        initialPageSize: 5,
        fetch: fetchImpl,
      }),
    { wrapper: ({ children }: { children: ReactNode }) => withClient(children) },
  )

describe('usePagedQuery 补臂', () => {
  it('无参 commit 以当前草稿提交(查询/回车语义)', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ items: [], total: 0, pageSize: 5 })
    const { result } = setup(fetchImpl)
    await waitFor(() => expect(result.current.isPending).toBe(false))

    act(() => {
      result.current.setDraft({ keyword: '稻' })
      result.current.commit()
    })
    await waitFor(() =>
      expect(fetchImpl).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, keyword: '稻' }),
        expect.anything(),
      ),
    )
    expect(result.current.filters).toEqual({ keyword: '稻' })
  })

  it('reset 丢弃草稿与提交态,回到初始筛选与第 1 页', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ items: [], total: 0, pageSize: 5 })
    const { result } = setup(fetchImpl)
    await waitFor(() => expect(result.current.isPending).toBe(false))

    act(() => {
      result.current.setPage(4)
      result.current.commit({ keyword: '旧词' })
    })
    await waitFor(() => expect(result.current.page).toBe(1))

    act(() => result.current.reset())
    expect(result.current.draftFilters).toEqual({})
    expect(result.current.filters).toEqual({})
    expect(result.current.page).toBe(1)

    act(() => result.current.commit())
    await waitFor(() =>
      expect(fetchImpl).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1 }),
        expect.anything(),
      ),
    )
    expect(fetchImpl).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ keyword: expect.anything() }),
      expect.anything(),
    )
  })

  it('取数返回 null(会话失效等)→ rows/total 落空档而非崩溃', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(null)
    const { result } = setup(fetchImpl)
    await waitFor(() => expect(result.current.isPending).toBe(false))
    expect(result.current.rows).toEqual([])
    expect(result.current.total).toBe(0)
  })
})
