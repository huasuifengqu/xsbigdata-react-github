import { describe, expect, it } from 'vitest'

import { ApiError } from './http'
import { createXsQueryClient, shouldRetryQuery } from './queryClient'

/**
 * QueryClient 装配单点(R2-2):重试接"再发一次可能真的不一样"的判据——
 * 网络层(status 0)/408/429/5xx 单次重试,业务 4xx、业务拒绝与非 ApiError 一律不重试。
 */

describe('shouldRetryQuery', () => {
  it.each([
    ['网络层失败(status 0)', 0, true],
    ['请求超时 408', 408, true],
    ['限流 429', 429, true],
    ['服务端 500', 500, true],
    ['网关 503', 503, true],
    ['业务参数错 400', 400, false],
    ['无权限 403', 403, false],
    ['不存在 404', 404, false],
  ])('%s → 重试=%s', (_name, status, expected) => {
    expect(shouldRetryQuery(new ApiError(status, 'x'))).toBe(expected)
  })

  it('非 ApiError(编程错误类异常)不重试', () => {
    expect(shouldRetryQuery(new Error('bug'))).toBe(false)
    expect(shouldRetryQuery(undefined)).toBe(false)
  })
})

describe('createXsQueryClient', () => {
  it('出厂即接判据重试:单次额度、只放行可重试档', () => {
    const retry = createXsQueryClient().getDefaultOptions().queries?.retry
    expect(typeof retry).toBe('function')
    const judge = retry as (failureCount: number, error: unknown) => boolean

    // 网络层失败首败重试,再败(单次额度用尽)即真失败
    expect(judge(0, new ApiError(0, '网络异常'))).toBe(true)
    expect(judge(1, new ApiError(0, '网络异常'))).toBe(false)
    // 业务 4xx 与非 ApiError 首败也不重试
    expect(judge(0, new ApiError(404, '不存在'))).toBe(false)
    expect(judge(0, new Error('bug'))).toBe(false)
  })

  it('默认口径:回窗不重拉、断线重连重取、15s 新鲜窗口、5 分钟缓存保留', () => {
    const queries = createXsQueryClient().getDefaultOptions().queries
    expect(queries?.refetchOnWindowFocus).toBe(false)
    expect(queries?.refetchOnReconnect).toBe(true)
    expect(queries?.staleTime).toBe(15_000)
    expect(queries?.gcTime).toBe(5 * 60_000)
    expect(createXsQueryClient().getDefaultOptions().mutations?.retry).toBe(0)
  })

  it('工厂语义:每次调用得一份全新实例(缓存池不跨用例串味)', () => {
    expect(createXsQueryClient()).not.toBe(createXsQueryClient())
  })
})
