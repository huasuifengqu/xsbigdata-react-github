import { QueryClient, type QueryClientConfig } from '@tanstack/react-query'

import { ApiError } from './http'

/**
 * QueryClient 的单一装配点(R2-2):出口是工厂,每调一次得一份全新实例。
 * 实例一旦是模块级单例,所有用例就共用同一个缓存池——前一个用例写进去的键会被后一个
 * 命中(失效次数/就地补丁的桩互相串味);工厂化让"重试接没接判据"成为一条单测。
 * web 与 portal 各自装配一份(双 SPA 独立池是既定形态),默认配置由此单点保证同口径。
 *
 * 全局默认关闭聚焦重取，重连时允许重新获取过期查询。数据默认 15 秒内视为新鲜，
 * 查询无人订阅后保留 5 分钟。写操作默认不自动重试。
 */

/** 可重试状态码:408 请求超时、429 限流;5xx 走区间判定覆盖网关自产的 502/503/504。
 * 400/403/404 与"200 + success=false"的业务拒绝经传输层都归一为 ApiError,重试必然
 * 拿到同一份答复,只是把失败请求翻倍、把错误提示推迟一个 RTT;status===0 是网络层失败
 * (超时/断网,响应未到达),再发一次可能真的不一样 */
const RETRYABLE_STATUS = new Set([408, 429])

/** 查询失败是否重试:只重试"再发一次可能真的不一样"的错误。
 * 非 ApiError(编程错误类 JS 异常)同样不重试:再发一次也修不好代码 */
export function shouldRetryQuery(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  if (error.status === 0) return true
  return RETRYABLE_STATUS.has(error.status) || error.status >= 500
}

export function createXsQueryClient(config?: QueryClientConfig): QueryClient {
  return new QueryClient({
    ...config,
    defaultOptions: {
      ...config?.defaultOptions,
      queries: {
        // 符合条件的查询最多重试一次，延迟沿用 TanStack Query 默认值。
        retry: (failureCount, error) => failureCount < 1 && shouldRetryQuery(error),
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        staleTime: 15_000,
        gcTime: 5 * 60_000,
      },
      mutations: { retry: 0 },
    },
  })
}
