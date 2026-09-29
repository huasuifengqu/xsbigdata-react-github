import { afterEach, describe, expect, it, vi } from 'vitest'

import { newIdempotencyKey } from './idempotencyKey'

/**
 * 幂等键回退臂:非安全上下文(http 内网源)没有 crypto.randomUUID,
 * 按 RFC 4122 v4 位型自拼,产出形状与 randomUUID 逐字同形。
 * node 环境 native randomUUID 恒在,桩掉以走进回退路径。
 */

const V4_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('newIdempotencyKey(缺 native randomUUID 回退)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('只有 getRandomValues 时自拼 v4 位型 UUID', () => {
    const realCrypto = globalThis.crypto
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes: Uint8Array) => realCrypto.getRandomValues(bytes),
    })
    expect(newIdempotencyKey()).toMatch(V4_SHAPE)
  })

  it('连发自拼键互不相同(随机源真在出数)', () => {
    const realCrypto = globalThis.crypto
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes: Uint8Array) => realCrypto.getRandomValues(bytes),
    })
    const keys = new Set(Array.from({ length: 16 }, () => newIdempotencyKey()))
    expect(keys.size).toBe(16)
  })
})
