import * as signalR from '@microsoft/signalr'
import { describe, expect, it } from 'vitest'
import { isUnauthorizedRetryReason } from './signalr'

/**
 * 重连 401 判定纯函数单测(审查 N1):
 * signalr 10.x 重连时 retryReason 永远不是 HttpError——negotiate 非 200 先 reject 普通
 * Error,再被包装为 FailedToNegotiateWithServerError(直接 extends Error)。
 * 这里钉住消息特征判定,防止回退为 instanceof 判死代码。
 */
describe('isUnauthorizedRetryReason', () => {
  it('原生 HttpError 按 statusCode 判定(401 命中,其余放过)', () => {
    expect(isUnauthorizedRetryReason(new signalR.HttpError('未授权', 401))).toBe(true)
    expect(isUnauthorizedRetryReason(new signalR.HttpError('服务错误', 500))).toBe(false)
  })

  it('negotiate 层包装错误(消息内嵌 Status code 401)命中', () => {
    // HttpConnection catch 包装后的形态:"Failed to complete negotiation with the server: " + e
    const wrapped = new Error(
      "Failed to complete negotiation with the server: HttpError: There was an error invoking the transport: Status code '401'",
    )
    expect(isUnauthorizedRetryReason(wrapped)).toBe(true)
  })

  it('negotiate 非 200 直接拒绝的普通 Error 命中', () => {
    expect(
      isUnauthorizedRetryReason(new Error("Unexpected status code returned from negotiate '401'")),
    ).toBe(true)
  })

  it('其他状态码与网络错误不误判', () => {
    expect(
      isUnauthorizedRetryReason(new Error("Unexpected status code returned from negotiate '500'")),
    ).toBe(false)
    expect(
      isUnauthorizedRetryReason(
        new Error('Error: NetworkError when attempting to fetch resource.'),
      ),
    ).toBe(false)
    expect(isUnauthorizedRetryReason(null)).toBe(false)
    expect(isUnauthorizedRetryReason(undefined)).toBe(false)
    expect(isUnauthorizedRetryReason('Status code 401')).toBe(false)
  })
})
