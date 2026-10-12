// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, apiErrorMessage, createXsHttp, ensureCsrfToken, withSignal } from './http'

/**
 * HTTP 基座(CLAUDE.md 权威约定 1 的实现)传输管线契约:
 * 信封三态、双错误口径、CSRF 双提交、401 回调、传输层文案分档。
 * fetch 全程 stub,只断言请求形态与解读行为,不测网络真值。
 */

const jsonResponse = (status: number, body: unknown) =>
  new Response(body === undefined ? undefined : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

let onSessionExpired: ReturnType<typeof vi.fn>
let http: ReturnType<typeof createXsHttp>
const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  onSessionExpired = vi.fn()
  http = createXsHttp({ onSessionExpired })
  // jsdom 不随用例串 cookie:先清再设
  for (const name of ['XSRF-REQUEST'])
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('信封三态', () => {
  it('合法信封 success=true 解包 data', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { success: true, data: { id: 7 }, message: null }),
    )
    await expect(http.get('/api/x')).resolves.toEqual({ id: 7 })
  })

  it('合法信封 success=false 抛 ApiError(message)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { success: false, data: null, message: '登录名已被使用' }),
    )
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).message).toBe('登录名已被使用')
  })

  it('非信封载荷(文件流/数组)直通原始值', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, [1, 2, 3]))
    await expect(http.get('/api/x')).resolves.toEqual([1, 2, 3])
  })

  it('带 success 字段但形状不符当场拒(malformed)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: 'yes', data: null }))
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).message).toBe('服务响应格式异常,请稍后重试')
  })

  it('响应体非 JSON 且 200 非信封 → 直通(undefined)', async () => {
    fetchMock.mockResolvedValueOnce(new Response('not-json', { status: 200 }))
    await expect(http.get('/api/x')).resolves.toBeUndefined()
  })
})

describe('信封机器码透传', () => {
  it('200 业务失败信封带 code → ApiError.code 原样透传', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        success: false,
        data: null,
        message: '登录验证已失效,请重新登录',
        code: 'TwoFactorTicketInvalid',
      }),
    )
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).code).toBe('TwoFactorTicketInvalid')
    expect((err as ApiError).message).toBe('登录验证已失效,请重新登录')
  })

  it('业务失败无 code 字段(存量端点)→ code 归一 null', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { success: false, data: null, message: '登录名已被使用' }),
    )
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).code).toBeNull()
  })

  it('非 200 失败信封带 code → 与业务失败同构透传', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, {
        success: false,
        data: null,
        message: '绑定会话已过期',
        code: 'TwoFactorSetupSessionInvalid',
      }),
    )
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).status).toBe(400)
    expect((err as ApiError).code).toBe('TwoFactorSetupSessionInvalid')
  })

  it('ProblemDetails(全局异常兜底)无 code → null', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { title: '数据库约束冲突' }))
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).code).toBeNull()
  })

  it('信封 code 形状异常(非字符串)不触发 malformed,按无码处理', async () => {
    // EnvelopeCheck 只核稳定字段 success/message,code 不进校核面(加可空字段不触发 malformed)
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { success: false, data: null, message: '操作失败', code: 42 }),
    )
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).message).toBe('操作失败')
    expect((err as ApiError).code).toBeNull()
  })

  it('传输层错误(超时/断网)code 恒 null', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).code).toBeNull()
  })
})

describe('错误双口径', () => {
  it.each([
    [
      'ProblemDetails 优先取 title',
      500,
      { title: '数据库约束冲突', message: '内部细节不透传' },
      '数据库约束冲突',
    ],
    ['业务失败取 message', 409, { title: null, message: '设备编号已存在' }, '设备编号已存在'],
    ['无服务端文案 403 给权限口径', 403, undefined, '无权限访问该内容,如有疑问请联系管理员'],
    ['无服务端文案 5xx 归服务不可用档', 503, undefined, '服务暂时不可用,请稍后重试'],
    ['无服务端文案 404 给内容不存在档', 404, undefined, '请求的内容不存在'],
    ['无服务端文案 429 给限流档', 429, undefined, '请求过于频繁,请稍后重试'],
    ['无服务端文案其余 4xx 保留状态码口径', 409, undefined, '请求失败(409)'],
  ])('%s', async (_name, status, body, expected) => {
    fetchMock.mockResolvedValueOnce(jsonResponse(status, body))
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).status).toBe(status)
    expect((err as ApiError).message).toBe(expected)
  })

  it('401 触发会话失效回调并抛错', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, undefined))
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect(onSessionExpired).toHaveBeenCalledOnce()
    expect((err as ApiError).status).toBe(401)
  })

  it('网络层失败归一为 status 0 网络文案', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).status).toBe(0)
    expect((err as ApiError).message).toBe('网络异常,请检查网络连接后重试')
  })

  it('超时中止归一为超时文案', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'))
    const err = await http.post('/api/x', {}).catch((e: unknown) => e)
    expect((err as ApiError).status).toBe(0)
    expect((err as ApiError).message).toBe('请求超时,请稍后重试')
  })
})

describe('请求形态', () => {
  it('cookie 有令牌时写请求附 X-XSRF-TOKEN,GET 不附', async () => {
    document.cookie = 'XSRF-REQUEST=tok-123; path=/'
    fetchMock.mockResolvedValue(jsonResponse(200, { success: true, data: null, message: null }))

    await http.post('/api/x', { a: 1 })
    const postHeaders = fetchMock.mock.calls[0][1].headers as Headers
    expect(postHeaders.get('X-XSRF-TOKEN')).toBe('tok-123')
    expect(postHeaders.get('Content-Type')).toBe('application/json')

    await http.get('/api/x')
    const getHeaders = fetchMock.mock.calls[1][1].headers as Headers
    expect(getHeaders.get('X-XSRF-TOKEN')).toBeNull()
  })

  it('无令牌 cookie 时不伪造空头', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true, data: null, message: null }))
    await http.post('/api/x', {})
    expect((fetchMock.mock.calls[0][1].headers as Headers).get('X-XSRF-TOKEN')).toBeNull()
  })

  it('FormData 不设 Content-Type(multipart boundary 由浏览器生成)', async () => {
    document.cookie = 'XSRF-REQUEST=tok-123; path=/'
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true, data: null, message: null }))
    await http.post('/api/x', new FormData())
    const headers = fetchMock.mock.calls[0][1].headers as Headers
    expect(headers.get('X-XSRF-TOKEN')).toBe('tok-123')
    expect(headers.get('Content-Type')).toBeNull()
    expect(fetchMock.mock.calls[0][1].body).toBeInstanceOf(FormData)
  })

  it('显式 headers(Idempotency-Key 等)合并进请求', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true, data: null, message: null }))
    await http.post('/api/x', {}, { headers: { 'Idempotency-Key': 'k-1' } })
    expect((fetchMock.mock.calls[0][1].headers as Headers).get('Idempotency-Key')).toBe('k-1')
  })

  it('credentials 同源携带(会话凭据只在 Cookie)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true, data: null, message: null }))
    await http.get('/api/x')
    expect(fetchMock.mock.calls[0][1].credentials).toBe('same-origin')
  })

  it('调用方 signal 与超时信号合并:取消即传导到 fetch', async () => {
    const controller = new AbortController()
    // fetch 挂起不返回,靠取消路径掐断
    fetchMock.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('The operation was aborted.', 'AbortError')),
          )
        }),
    )
    const pending = http.get('/api/x', withSignal(controller.signal))
    controller.abort()
    const err = await pending.catch((e: unknown) => e)
    expect((err as ApiError).status).toBe(0)
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
  })
})

describe('其余方法', () => {
  it('put/delete 方法与载荷形态', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { success: true, data: null, message: null }))
    await http.put('/api/x/7', { a: 1 })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/x/7')
    expect(fetchMock.mock.calls[0][1].method).toBe('PUT')
    expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify({ a: 1 }))

    await http.delete('/api/x/7')
    expect(fetchMock.mock.calls[1][1].method).toBe('DELETE')
    expect(fetchMock.mock.calls[1][1].body).toBeUndefined()
  })
})

describe('周边', () => {
  it('apiErrorMessage:ApiError 透传文案,其余给兜底', () => {
    expect(apiErrorMessage(new ApiError(400, '原密码不正确'))).toBe('原密码不正确')
    expect(apiErrorMessage(new Error('stack leak'))).toBe('操作失败,请重试')
    expect(apiErrorMessage(null, '回退文案')).toBe('回退文案')
  })

  it('ensureCsrfToken 以 same-origin 调签发端点且失败静默', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await ensureCsrfToken()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/csrf', { credentials: 'same-origin' })

    fetchMock.mockRejectedValueOnce(new TypeError('down'))
    await expect(ensureCsrfToken()).resolves.toBeUndefined()
  })
})
