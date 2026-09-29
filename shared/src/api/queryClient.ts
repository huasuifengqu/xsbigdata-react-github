import { QueryClient, type QueryClientConfig } from '@tanstack/react-query'

import { ApiError } from './http'

/**
 * QueryClient 的单一装配点(R2-2):出口是工厂,每调一次得一份全新实例。
 * 实例一旦是模块级单例,所有用例就共用同一个缓存池——前一个用例写进去的键会被后一个
 * 命中(失效次数/就地补丁的桩互相串味);工厂化让"重试接没接判据"成为一条单测。
 * web 与 portal 各自装配一份(双 SPA 独立池是既定形态),默认配置由此单点保证同口径。
 *
 * 全局默认:窗口聚焦不重拉(大屏/台账场景回窗闪数据是噪音)、断线重连重取、15s 一致性
 * 窗口、缓存保留 5 分钟;mutation 一律不重试(写操作由页面显式处置)。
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
        // 判据重试:单次额度(再发一次仍失败就是真失败,不做指数退避,页面已有错误态给出路)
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
