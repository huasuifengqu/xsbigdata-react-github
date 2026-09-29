import { describe, expect, it, vi } from 'vitest'

import { guardsOf, preloadGuardChunks, schemaMismatchError, withGuard } from './schemas-loader'
import { ApiError } from './http'

/**
 * 响应守卫装载点(R8-2)判据:按域动态装载可复用;withGuard 校核不过当场拒
 * (status 0、上下文进文案);请求失败原样穿透;守卫 chunk 拉取失败/谓词取值异常
 * 降级放行且失败不驻留(下次调用重新装载)。
 * chunk 失败臂用 etl 域承载:该域不在入口预热清单,且 vi.doMock 在用例运行期挂/摘,
 * 保证失败用例命中装载器而非命中其它用例已预热好的缓存。
 */

describe('guardsOf / preloadGuardChunks', () => {
  it('按域装载守卫模块,重复取用复用同一份模块', async () => {
    const first = await guardsOf('common')
    expect(typeof first.isChallenge).toBe('function')
    expect(await guardsOf('common')).toBe(first)
  })

  it('入口预热:四个常驻域可在入口并行装载', async () => {
    preloadGuardChunks()
    const [portal, portalAdmin, screen] = await Promise.all([
      guardsOf('portal'),
      guardsOf('portal-admin'),
      guardsOf('screen'),
    ])
    expect(typeof portal.isArticleDetailItem).toBe('function')
    expect(typeof portalAdmin.isPortalAdminUserRow).toBe('function')
    expect(typeof screen.isNameValueRow).toBe('function')
  })

  it('其余各域装载器同样按需可达', async () => {
    const [auth, system, archives, devices, census] = await Promise.all([
      guardsOf('auth'),
      guardsOf('system'),
      guardsOf('archives'),
      guardsOf('devices'),
      guardsOf('census'),
    ])
    for (const guards of [auth, system, archives, devices, census]) {
      expect(Object.keys(guards).length).toBeGreaterThan(0)
    }
  })
})

describe('withGuard', () => {
  it('载荷过守卫后原样返回(不复制不改写)', async () => {
    const payload = { captchaId: 'c-1', image: 'data:image/png;base64,x' }
    await expect(
      withGuard(
        Promise.resolve(payload),
        'common',
        '/api/auth/captcha',
        'Challenge',
        (g) => g.isChallenge,
      ),
    ).resolves.toBe(payload)
  })

  it('形状漂移当场拒:status 0、路径与期望形状进文案', async () => {
    const err = await withGuard(
      Promise.resolve({ captchaId: 42 }),
      'common',
      '/api/auth/captcha',
      'Challenge',
      (g) => g.isChallenge,
    ).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(0)
    expect((err as ApiError).message).toContain('/api/auth/captcha')
    expect((err as ApiError).message).toContain('Challenge')
  })

  it('请求本身失败原样穿透,守卫不掺和错误路径', async () => {
    const boom = new ApiError(503, '请求失败(503)')
    await expect(
      withGuard(Promise.reject(boom), 'common', '/api/x', 'T', () => () => true),
    ).rejects.toBe(boom)
  })

  it('谓词取值异常降级放行(宁可放过不可误杀)', async () => {
    const payload = { anything: true }
    await expect(
      withGuard(Promise.resolve(payload), 'common', '/api/x', 'T', () => {
        throw new Error('谓词取值异常')
      }),
    ).resolves.toBe(payload)
  })
})

describe('chunk 失败与失败不驻留(etl 桩域)', () => {
  const CHUNK_DOWN = 'chunk 拉取失败'
  const ETL_GUARDS = './contracts/guards/etl.guards'

  it('守卫 chunk 拉取失败 → 降级放行成功的业务响应', async () => {
    vi.doMock(ETL_GUARDS, () => {
      throw new Error(CHUNK_DOWN)
    })
    try {
      const payload = { runs: [] }
      await expect(
        withGuard(
          Promise.resolve(payload),
          'etl',
          '/api/etl/runs',
          'SyncRunRow',
          (g) => g.isSyncRunRow,
        ),
      ).resolves.toBe(payload)
    } finally {
      vi.doUnmock(ETL_GUARDS)
    }
  })

  it('失败不驻留:失败后再次装载重新发起并成功(而非复用被拒的旧 promise)', async () => {
    // vitest 会把桩工厂的抛错包一层自己的报错文案,这里只判「装载确实被拒」
    vi.doMock(ETL_GUARDS, () => {
      throw new Error(CHUNK_DOWN)
    })
    await expect(guardsOf('etl')).rejects.toThrow()
    vi.doUnmock(ETL_GUARDS)
    // 若失败驻留,这里会复用上一条被拒 promise 再次 rejects;清槽重装则落回真模块
    const guards = await guardsOf('etl')
    expect(typeof guards.isSyncRunRow).toBe('function')
  })

  it('schemaMismatchError:status 0 且上下文进文案(只点形状不透载荷)', () => {
    const err = schemaMismatchError('/api/screen/nodes 期望 MapNodeRow')
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(0)
    expect(err.message).toBe('接口返回数据格式异常(/api/screen/nodes 期望 MapNodeRow)')
  })
})
