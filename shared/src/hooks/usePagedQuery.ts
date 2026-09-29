import type { PagedResult } from '../api/types'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 服务端分页列表的统一状态机(page/pageSize + 筛选草稿/提交双态):
 * page/pageSize + 筛选参数的"草稿/提交"双态(输入不触发查询,点查询或回车才 commit),
 * queryKey 含全部提交态参数,AbortSignal 透传实现竞态取消。
 * extraFilters 由调用方声明(审计的事件类型/时间范围等),与 keyword 同走 commit 语义。
 */
export function usePagedQuery<T, F extends object>({
  queryKey,
  fetch,
  initialFilters,
  initialPageSize = 10,
  enabled = true,
}: {
  queryKey: readonly string[]
  fetch: (
    q: { page: number; pageSize: number } & F,
    signal: AbortSignal,
  ) => Promise<PagedResult<T> | null>
  initialFilters: F
  initialPageSize?: number
  /** false 时不发请求(页签懒加载场景)。 */
  enabled?: boolean
}) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(initialPageSize)
  const [draftFilters, setDraftFilters] = useState<F>(initialFilters)
  const [filters, setFilters] = useState<F>(initialFilters)
  // 草稿的同步镜像:无参 commit 在 setDraft 之后同帧调用时,渲染闭包里的 draftFilters 还是旧值
  const draftRef = useRef<F>(initialFilters)

  const query = useQuery({
    queryKey: [...queryKey, page, pageSize, filters],
    // boundaries-exempt: 此 fetch 是调用方注入的取数函数形参,非全局 fetch——文本守卫射程外
    queryFn: ({ signal }) => fetch({ page, pageSize, ...filters }, signal),
    placeholderData: keepPreviousData,
    enabled,
  })

  // refetch 引用恒定(最新 query 经 ref 中转):调用方可安全把它列入 effect 依赖,
  // 不会随每次渲染 teardown 重挂而丢失在途回调(告警页 SignalR 防抖重拉依赖此语义)。
  const queryRef = useRef(query)
  useEffect(() => {
    queryRef.current = query
  })
  const refetch = useCallback(() => queryRef.current.refetch(), [])

  const mergeDraft = (next: Partial<F>) => {
    const merged = { ...draftRef.current, ...next }
    draftRef.current = merged
    return merged
  }

  return {
    page,
    pageSize,
    draftFilters,
    filters,
    /** 提交查询:不带增量 = 以当前草稿提交(查询/回车);带增量 = 同步改草稿并提交(下拉即选即查)。 */
    commit: (next?: Partial<F>) => {
      setPage(1)
      if (next) {
        const merged = mergeDraft(next)
        setDraftFilters(merged)
        setFilters((f) => ({ ...f, ...next }))
      } else {
        setFilters(draftRef.current)
      }
    },
    /** 只改草稿不提交(文本输入时);同步落 draftRef,保证同帧 commit 读到最新草稿。 */
    setDraft: (next: Partial<F>) => setDraftFilters(mergeDraft(next)),
    setPage,
    setPageSize,
    reset: () => {
      draftRef.current = initialFilters
      setDraftFilters(initialFilters)
      setFilters(initialFilters)
      setPage(1)
    },
    rows: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    isPending: query.isPending,
    isError: query.isError,
    error: query.error,
    refetch,
  }
}
