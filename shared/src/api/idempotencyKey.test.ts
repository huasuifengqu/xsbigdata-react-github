import { describe, expect, it } from 'vitest'

import { idempotencyKeyHeaders, newIdempotencyKey } from './idempotencyKey'

/**
 * 幂等键(R6):缺 native randomUUID 的 http 内网源按 RFC 4122 v4 位型自拼——
 * 产出与 randomUUID 同形,版本 nibble 落 4、变体 nibble 落 8-b。
 */

const V4_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('newIdempotencyKey', () => {
  it('产出 v4 UUID 形状(版本/变体位钉死)', () => {
    expect(newIdempotencyKey()).toMatch(V4_SHAPE)
  })

  it('连发多枚互不相同', () => {
    const keys = new Set(Array.from({ length: 32 }, () => newIdempotencyKey()))
    expect(keys.size).toBe(32)
  })
})

describe('idempotencyKeyHeaders', () => {
  it('有键产出 Idempotency-Key 头', () => {
    expect(idempotencyKeyHeaders('k-abc')).toEqual({ headers: { 'Idempotency-Key': 'k-abc' } })
  })

  it('无键返回 undefined(不该去重的请求不认领)', () => {
    expect(idempotencyKeyHeaders()).toBeUndefined()
    expect(idempotencyKeyHeaders(undefined)).toBeUndefined()
  })
})
