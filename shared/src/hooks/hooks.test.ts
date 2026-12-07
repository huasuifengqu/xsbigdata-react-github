// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { useGuardedSubmit } from './useGuardedSubmit'
import { usePagedQuery } from './usePagedQuery'

/**
 * hooks 层(usePagedQuery 状态机 / useGuardedSubmit 提交防重):以 renderHook + createElement
 * 接线(文件保持 .ts 以同时命中 web vitest 的 shared include 通配),react-query 裸用不 mock。
 */

function withClient(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return createElement(QueryClientProvider, { client }, children)
}

const ROW = { id: 1, name: 'a' }

describe('usePagedQuery', () => {
  type Row = typeof ROW
  const setup = (
    fetchImpl: (q: { page: number; pageSize: number }, signal?: AbortSignal) => Promise<Paged<Row>>,
  ) =>
    renderHook(
      () =>
        usePagedQuery<Row>({
          queryKey: ['t'],
          initialFilters: {},
          initialPageSize: 2,
          fetch: fetchImpl,
        }),
      { wrapper: ({ children }: { children: ReactNode }) => withClient(children) },
    )

  it('初载按初始页大小取数并透出分页载荷', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ items: [ROW], total: 11, pageSize: 2 })
    const { result } = setup(fetchImpl)
    await waitFor(() => expect(result.current.rows).toEqual([ROW]))
    expect(result.current.total).toBe(11)
    expect(result.current.page).toBe(1)
    expect(result.current.isPending).toBe(false)
    expect(fetchImpl).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, pageSize: 2 }),
      expect.anything(),
    )
  })

  it('翻页以当前页参数重新取数', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ items: [], total: 0, pageSize: 2 })
    const { result } = setup(fetchImpl)
    await waitFor(() => expect(result.current.isPending).toBe(false))
    act(() => result.current.setPage(3))
    await waitFor(() =>
      expect(fetchImpl).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 3, pageSize: 2 }),
        expect.anything(),
      ),
    )
  })

  it('commit 增量同步改草稿并落回第 1 页', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ items: [], total: 0, pageSize: 2 })
    const { result } = setup(fetchImpl)
    await waitFor(() => expect(result.current.isPending).toBe(false))
    act(() => {
      result.current.setPage(5)
      result.current.commit({ category: 'Land' })
    })
    await waitFor(() =>
      expect(fetchImpl).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, category: 'Land' }),
        expect.anything(),
      ),
    )
  })

  it('取数失败落错误态且不吞异常', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('down'))
    const { result } = setup(fetchImpl)
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toBeTruthy()
  })
})

describe('useGuardedSubmit', () => {
  type Mutation = Parameters<typeof useGuardedSubmit>[0]

  const makeMutation = (overrides: Partial<Pick<Mutation, 'isPending' | 'isSuccess'>> = {}) =>
    ({ isPending: false, isSuccess: false, ...overrides }) as Mutation

  it('空闲时执行 thunk 并交出当前幂等键', () => {
    let seenKey: string | undefined
    const { result } = renderHook(() => useGuardedSubmit(makeMutation()), {
      wrapper: ({ children }: { children: ReactNode }) => withClient(children),
    })
    act(() =>
      result.current.run((key) => {
        seenKey = key
      }),
    )
    expect(seenKey).toMatch(/^[0-9a-f-]{36}$/)
    expect(result.current.busy).toBe(false)
  })

  it('busy 期吞掉整个提交流程(重入守卫)', () => {
    const thunk = vi.fn()
    const { result } = renderHook(() => useGuardedSubmit(makeMutation({ isPending: true })), {
      wrapper: ({ children }: { children: ReactNode }) => withClient(children),
    })
    act(() => result.current.run(thunk))
    expect(thunk).not.toHaveBeenCalled()
    expect(result.current.busy).toBe(true)
  })

  it('成功后再点换新键(两个意图不共用一枚)', () => {
    const keys: string[] = []
    const mutation = makeMutation()
    const { result, rerender } = renderHook(() => useGuardedSubmit(mutation), {
      wrapper: ({ children }: { children: ReactNode }) => withClient(children),
    })
    act(() => result.current.run((key) => keys.push(key)))
    mutation.isSuccess = true
    rerender()
    act(() => result.current.run((key) => keys.push(key)))
    expect(keys).toHaveLength(2)
    expect(keys[0]).not.toBe(keys[1])
  })
})

type Paged<T> = { items: T[]; total: number; pageSize: number }
