import { describe, expect, it, vi } from 'vitest'

import type { PortalSupplyStatus } from '../api/contracts/enums'
import { supplyRowActions } from './portal'

/**
 * 供需行操作判据单测(R5-3):状态 × 动作全组合矩阵钉死(4 状态 × 4 动作),
 * 与服务端约束(PortalSupplyEndpoints.cs:改/删仅非公开态;撤无状态闸;审无前置)同源,
 * 判据口径漂移先在这里红。
 */

const ALL_STATUSES = ['PendingReview', 'Published', 'Rejected', 'Withdrawn'] as const

/** 期望矩阵(逐格钉死:canEdit/canWithdraw/canRemove/canReview)。 */
const EXPECTED: Record<PortalSupplyStatus, [boolean, boolean, boolean, boolean]> = {
  PendingReview: [false, true, false, true],
  Published: [false, true, false, true],
  Rejected: [true, false, true, true],
  Withdrawn: [true, false, true, true],
}

describe('supplyRowActions(状态 × 动作全组合)', () => {
  for (const status of ALL_STATUSES) {
    it(`${status}: ${EXPECTED[status].join('/')}`, () => {
      expect(supplyRowActions(status)).toEqual({
        canEdit: EXPECTED[status][0],
        canWithdraw: EXPECTED[status][1],
        canRemove: EXPECTED[status][2],
        canReview: EXPECTED[status][3],
      })
    })
  }

  it('动作键穷尽:判据恰为 edit/withdraw/remove/review 四键', () => {
    expect(Object.keys(supplyRowActions('PendingReview')).sort()).toEqual([
      'canEdit',
      'canRemove',
      'canReview',
      'canWithdraw',
    ])
  })
})

// ---- hooks 部分(useSupplyList / useSupplyRowActions):renderHook + QueryClient 接线 ----
// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'

import { useSupplyList, useSupplyRowActions } from './portal'

function withClient(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return createElement(QueryClientProvider, { client }, children)
}

describe('useSupplyList', () => {
  it('分类空串省略 category 参数,非空透传', async () => {
    const list = vi.fn().mockResolvedValue({ items: [], total: 0, pageSize: 12 })
    const { result } = renderHook(() => useSupplyList({ list }), {
      wrapper: ({ children }: { children: ReactNode }) => withClient(children),
    })
    await waitFor(() => expect(list).toHaveBeenCalledOnce())
    expect(list).toHaveBeenCalledWith({ page: 1, pageSize: 12 }, expect.anything())

    act(() => result.current.commit({ category: 'Land' }))
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 12, category: 'Land' },
        expect.anything(),
      ),
    )
  })
})

describe('useSupplyRowActions', () => {
  const makeApi = () => ({
    publish: vi.fn().mockResolvedValue(1),
    update: vi.fn().mockResolvedValue(undefined),
    withdraw: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  })

  it('save 无 editId 走 publish 并携带幂等键', async () => {
    const api = makeApi()
    const { result } = renderHook(() => useSupplyRowActions(api), {
      wrapper: ({ children }: { children: ReactNode }) => withClient(children),
    })
    act(() =>
      result.current.save.mutate({
        body: { category: 'Land', title: 't', content: 'c', contactPhone: '1' },
        key: 'k-1',
      }),
    )
    await waitFor(() =>
      expect(api.publish).toHaveBeenCalledWith(expect.objectContaining({ title: 't' }), 'k-1'),
    )
  })

  it('save 带 editId 走 update(PUT 天然幂等,不带键)', async () => {
    const api = makeApi()
    const { result } = renderHook(() => useSupplyRowActions(api), {
      wrapper: ({ children }: { children: ReactNode }) => withClient(children),
    })
    act(() =>
      result.current.save.mutate({
        body: { category: 'Land', title: 't2', content: 'c', contactPhone: '1' },
        key: 'k-2',
        editId: 7,
      }),
    )
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith(7, expect.objectContaining({ title: 't2' })),
    )
    expect(api.publish).not.toHaveBeenCalled()
  })

  it('withdraw/remove 成功后动作解析', async () => {
    const api = makeApi()
    const { result } = renderHook(() => useSupplyRowActions(api), {
      wrapper: ({ children }: { children: ReactNode }) => withClient(children),
    })
    act(() => result.current.withdraw.mutate(3))
    await waitFor(() => expect(api.withdraw).toHaveBeenCalledWith(3))
    act(() => result.current.remove.mutate(4))
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(4))
  })
})
