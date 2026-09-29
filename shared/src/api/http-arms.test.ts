// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, apiErrorMessage, createXsHttp } from './http'

/**
 * HTTP 基座剩余臂(http.test.ts 钉主路径,这里钉防御分支):
 * 信封缺省字段的容忍面(undefined 防御)、success=false 且 message 缺失的兜底文案、
 * 双口径的空串判定(title/message 为空串视为无服务端文案)、非对象非数组的直通、
 * 显式 null 载荷不落体、空 message 的 ApiError 走兜底。
 */

const jsonResponse = (status: number, body: unknown) =>
  new Response(body === undefined ? undefined : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const fetchMock = vi.fn()
let http: ReturnType<typeof createXsHttp>

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  http = createXsHttp({ onSessionExpired: () => {} })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('信封字段的容忍面与兜底', () => {
  it('success=false 且 message 缺失(null/undefined)→ 兜底文案「操作失败」', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { success: false, data: null, message: null }),
    )
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).message).toBe('操作失败')

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: false, data: null }))
    const err2 = await http.get('/api/x').catch((e: unknown) => e)
    expect((err2 as ApiError).message).toBe('操作失败')
  })

  it('message 字段为非法类型(数字)→ 按畸形信封当场拒', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true, data: null, message: 123 }))
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).message).toBe('服务响应格式异常,请稍后重试')
  })

  it('原始标量载荷(数字)非信封 → 直通原值', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, 42))
    await expect(http.get('/api/x')).resolves.toBe(42)
  })

  it('无 success 字段的普通对象 → 直通原值', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { foo: 'bar' }))
    await expect(http.get('/api/x')).resolves.toEqual({ foo: 'bar' })
  })
})

describe('错误双口径的空串判定', () => {
  it('title 与 message 均为空串 → 视为无服务端文案,落到状态码口径', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(409, { title: '', message: '' }))
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).message).toBe('请求失败(409)')
  })

  it('title 为空串时回退取 message', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { title: '', message: '设备编号已存在' }))
    const err = await http.get('/api/x').catch((e: unknown) => e)
    expect((err as ApiError).message).toBe('设备编号已存在')
  })
})

describe('载荷与文案的防御分支', () => {
  it('显式 null 载荷不落体也不声明 JSON 类型', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true, data: null, message: null }))
    await http.post('/api/x', null, { timeout: 5_000 })
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined()
    expect((fetchMock.mock.calls[0][1].headers as Headers).get('Content-Type')).toBeNull()
  })

  it('空 message 的 ApiError 与非 ApiError 同走兜底文案', () => {
    expect(apiErrorMessage(new ApiError(400, ''))).toBe('操作失败,请重试')
    expect(apiErrorMessage(new ApiError(400, '原密码不正确'))).toBe('原密码不正确')
  })
})
