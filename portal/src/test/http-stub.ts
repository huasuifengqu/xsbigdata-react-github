import { vi } from 'vitest'

/**
 * 门户判据层测试共用的 fetch 桩工厂(不出网,响应形态与后端统一信封同形):
 * - 按「方法 + 完整 URL」精确路由应答,未命中当场抛错——新端点进测试必须显式登记,防静默放过;
 * - 记录每次调用供请求形态(方法/请求体/头)断言;
 * - 附带 CSRF cookie 与整页 location 的桩(会话失效口径的判据面)。
 */

/** 合法成功信封:传输层会解包出 data。 */
export function envelopeOk(data: unknown): Response {
  return new Response(JSON.stringify({ success: true, data, message: null }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** 任意状态码的 JSON 响应(错误口径/非信封分支用);body 缺省发空体。 */
export function jsonResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? undefined : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export interface FetchRoute {
  method: string
  /** 完整 URL(含查询串)精确匹配。 */
  url: string
  respond: () => Response | Promise<Response>
}

// 经无注解工厂推导(fetch 实现不回指本别名),避免 ReturnType↔注解互相循环
const makeFetchMock = (routes: FetchRoute[]) =>
  vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    const hit = routes.find((r) => r.method === method.toUpperCase() && r.url === url)
    if (!hit) throw new Error(`fetch 桩未配置:${method} ${url}`)
    return hit.respond()
  })

export type FetchMock = ReturnType<typeof makeFetchMock>

/** 桩掉全局 fetch 并按路由表应答。 */
export function stubFetch(routes: FetchRoute[]): FetchMock {
  const fetchMock = makeFetchMock(routes)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** 取第 n 次调用的 URL 与请求 init(没有该次调用即失败,避免下标越界静默)。 */
export function nthCall(mock: FetchMock, index: number): { url: string; init: RequestInit } {
  const call = mock.mock.calls[index]
  if (!call) throw new Error(`fetch 桩没有第 ${index} 次调用`)
  return { url: String(call[0] ?? ''), init: (call[1] ?? {}) as RequestInit }
}

/** 统计 URL 命中某路径子串的调用次数(单飞判据:同一探测端点的网络面)。 */
export function callCountByUrl(mock: FetchMock, urlPart: string): number {
  return mock.mock.calls.filter((c) => String(c[0] ?? '').includes(urlPart)).length
}

/** jsdom 不随用例串 cookie:清掉 CSRF 令牌,头注入判据才能从零开始。 */
export function clearXsrfCookie(): void {
  document.cookie = 'XSRF-REQUEST=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
}

export function setXsrfCookie(token: string): void {
  document.cookie = `XSRF-REQUEST=${token}; path=/`
}

/** 整页跳转桩:替换全局 location(会话失效/登出都读 pathname 并 assign)。返回 assign 记录。 */
export function stubLocation(pathname = '/', search = ''): ReturnType<typeof vi.fn> {
  const assign = vi.fn()
  vi.stubGlobal('location', {
    pathname,
    search,
    href: `http://localhost${pathname}${search}`,
    assign,
  })
  return assign
}
