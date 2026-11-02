// 生成器回归：夹具文档 → 入库产物逐字节钉住。
// 这套判据的来源：类型层从 openapi-typescript CLI 换成 gen-contracts.mjs 自 emit 时，
// 是用 CLI 输出当 oracle 双向比到逐字节一致才收的（沿革见 docs/adr/0001 的修订段）。
// CLI 已不在依赖树上，比对口径不能跟着丢，故落成这份入库夹具：改动渲染规则要先过这里的字节判据，
// 而不是等 CI 的契约 freshness 门把新产物当"合理产物"收下。
// 基线刷新：`CONTRACT_GEN_UPDATE=1 npx vitest run scripts/gen-contracts.test.mjs`，
// 刷新后 expected/ 的 diff 就是这次改动对产物的全部影响，逐行看过再入库。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ContractGenError, analyze, emitAll } from './gen-contracts.mjs'

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '__fixtures__', 'contract-gen')
const UPDATE = process.env.CONTRACT_GEN_UPDATE === '1'

const readFixtureDoc = () =>
  JSON.parse(fs.readFileSync(path.join(FIX, 'doc.json'), 'utf8').replaceAll('\r\n', '\n'))

/** 逐字节基线：正常路径读 expected/<rel> 比对，UPDATE 模式写基线。
 * 读侧统一换行——本机 checkout 受 core.autocrlf 影响会拿到 CRLF 副本，而产物恒为 LF，
 * 不归一就是"换台机器基线就红"的假失败（新鲜度判据看的是内容，不是行尾） */
function pin(rel, text) {
  const gold = path.join(FIX, 'expected', rel)
  if (UPDATE) {
    fs.mkdirSync(path.dirname(gold), { recursive: true })
    fs.writeFileSync(gold, text)
    return
  }
  expect(text, `产物 ${rel} 与基线不一致`).toBe(
    fs.readFileSync(gold, 'utf8').replaceAll('\r\n', '\n'),
  )
}

describe('夹具文档的产物逐字节钉住', () => {
  const files = emitAll(analyze(readFixtureDoc()))

  it('产物文件集合不变（新增/丢失域模块都要先过这里）', () => {
    pin('file-set.txt', `${[...files.keys()].sort().join('\n')}\n`)
  })

  it.each([...files])('%s 与基线逐字节一致', (rel, content) => {
    pin(rel, content)
  })

  it('同一份文档连发两次结果一致（生成链无隐藏状态）', () => {
    const again = emitAll(analyze(readFixtureDoc()))
    expect([...again.keys()].sort()).toEqual([...files.keys()].sort())
    for (const [rel, content] of again) expect(content, rel).toBe(files.get(rel))
  })

  it('analyze 不改动入参文档（纯函数层的硬判据）', () => {
    const doc = readFixtureDoc()
    const before = JSON.stringify(doc)
    analyze(doc)
    emitAll(analyze(doc))
    expect(JSON.stringify(doc)).toBe(before)
  })
})

// ---------------------------------------------------------------------------
// 文档变薄：以下每个形状都只在"违约"这一点上有意义，故各写一份最小文档
// ---------------------------------------------------------------------------

const schemaDoc = (schemas) => ({
  openapi: '3.0.1',
  info: { title: '最小夹具', version: '1.0.0' },
  paths: {},
  components: { schemas },
})

/** 把 schema 挂进 GET 读闭包（守卫面的不变量只在读路径上判） */
const readClosedDoc = (name, schema) => ({
  ...schemaDoc({
    Env: {
      type: 'object',
      properties: { data: { $ref: `#/components/schemas/${name}` } },
      required: ['data'],
    },
    [name]: schema,
  }),
  paths: {
    '/api/plots/{id}': {
      get: {
        responses: {
          200: {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Env' } } },
          },
        },
      },
    },
  },
})

/** 域内 GET 端点挂指定 200 content 表：信封闸的判据只看响应声明，与 schema 表内容无关 */
const docWith200Content = (content) => ({
  ...schemaDoc({
    Env: { type: 'object', properties: { data: { type: 'string' } }, required: ['data'] },
  }),
  paths: { '/api/plots': { get: { responses: { 200: { content } } } } },
})

describe('不变量违约一律抛错，不接受静默降档', () => {
  const cases = [
    [
      '文档没有 components.schemas',
      () => analyze({ openapi: '3.0.1', paths: {} }),
      /缺少 components\.schemas/,
    ],
    [
      'schema 位置出现未覆盖的关键字',
      () =>
        analyze(
          schemaDoc({ X: { type: 'object', patternProperties: { '^a': { type: 'string' } } } }),
        ),
      /未覆盖的关键字 patternProperties/,
    ],
    [
      '数组元组档 prefixItems 未覆盖',
      () => analyze(schemaDoc({ X: { type: 'array', prefixItems: [{ type: 'string' }] } })),
      /未覆盖的关键字 prefixItems/,
    ],
    [
      '$ref 指向 components.schemas 之外',
      () => analyze(schemaDoc({ X: { $ref: '#/components/responses/Failure' } })),
      /不是 components\.schemas 段内引用/,
    ],
    [
      'allOf 未覆盖',
      () => emitAll(analyze(schemaDoc({ X: { allOf: [{ type: 'string' }] } }))),
      /未覆盖 allOf/,
    ],
    [
      '读闭包里的具名 schema 不是 enum/object 档（守卫函数无处可发）',
      () => emitAll(analyze(readClosedDoc('Matrix', { type: 'array', items: { type: 'string' } }))),
      /不是 enum\/object 形状/,
    ],
    [
      'schema 级 readOnly/writeOnly 未覆盖',
      () => emitAll(analyze(schemaDoc({ X: { type: 'string', readOnly: true } }))),
      /readOnly\/writeOnly/,
    ],
    [
      '未覆盖的类型档',
      () => emitAll(analyze(schemaDoc({ X: { type: 'record' } }))),
      /未覆盖的 schema 类型档：record/,
    ],
    [
      '非标量 const',
      () =>
        emitAll(
          analyze(schemaDoc({ X: { const: [1, 2], type: 'array', items: { type: 'number' } } })),
        ),
      /非标量 const/,
    ],
    [
      '枚举出现非字符串档位',
      () => emitAll(analyze(schemaDoc({ BadEnum: { enum: [1, 2], type: 'integer' } }))),
      /非字符串档位/,
    ],
    [
      '读闭包里的对象出现部分必填',
      () =>
        analyze(
          readClosedDoc('Partial', {
            type: 'object',
            properties: { a: { type: 'string' }, b: { type: 'number' } },
            required: ['a'],
          }),
        ),
      /部分必填/,
    ],
    [
      '入口守卫名从路径派生时撞名',
      () =>
        analyze({
          ...schemaDoc({
            Env: { type: 'object', properties: { data: { type: 'string' } }, required: ['data'] },
          }),
          paths: {
            '/api/plots/a-b': {
              get: {
                responses: {
                  200: {
                    content: {
                      'application/json': { schema: { $ref: '#/components/schemas/Env' } },
                    },
                  },
                },
              },
            },
            '/api/plots/a--b': {
              get: {
                responses: {
                  200: {
                    content: {
                      'application/json': { schema: { $ref: '#/components/schemas/Env' } },
                    },
                  },
                },
              },
            },
          },
        }),
      /入口守卫名冲突/,
    ],
    [
      '域内 JSON 200 的响应体不是信封 $ref（载荷活在单源之外）',
      () =>
        analyze(
          docWith200Content({
            'application/json': {
              schema: { type: 'object', properties: { ok: { type: 'boolean' } } },
            },
          }),
        ),
      /不是信封 \$ref/,
    ],
    ['域内 200 一个媒体类型都没声明', () => analyze(docWith200Content({})), /没有任何响应体/],
    [
      '域内 JSON data 是空模式（没有 shape 的匿名载荷，未登记白名单）',
      () => analyze(readClosedDoc('Opaque', {})),
      /没有任何形状约束/,
    ],
    [
      '信封 schema 没有 data 属性（不是 ApiResponse<T> 的形状）',
      () =>
        analyze({
          ...schemaDoc({
            Env: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
          }),
          paths: {
            '/api/plots': {
              get: {
                responses: {
                  200: {
                    content: {
                      'application/json': { schema: { $ref: '#/components/schemas/Env' } },
                    },
                  },
                },
              },
            },
          },
        }),
      /没有 data 属性/,
    ],
  ]

  it.each(cases)('%s', (_label, run, message) => {
    expect(run).toThrowError(ContractGenError)
    expect(run).toThrowError(message)
  })
})

describe('信封闸的放行面：文件流与带参数的媒体类型', () => {
  it('只声明非 JSON 媒体类型的 200（导出/附件/验证码图片）不报错也不产守卫', () => {
    const doc = docWith200Content({
      'application/zip': { schema: { type: 'string', format: 'binary' } },
    })
    expect(() => analyze(doc)).not.toThrow()
    expect(analyze(doc).entryGuards).toHaveLength(0)
  })

  it('登记在 OPAQUE_DATA_ENDPOINTS 的第三方透传端点（data → JsonElement 空模式）放行', () => {
    const doc = {
      ...schemaDoc({
        Env: {
          type: 'object',
          properties: { data: { $ref: '#/components/schemas/JsonElement' } },
          required: ['data'],
        },
        JsonElement: {},
      }),
      paths: {
        '/api/device-info/realtime/{deviceId}': {
          get: {
            responses: {
              200: {
                content: {
                  'application/json': { schema: { $ref: '#/components/schemas/Env' } },
                },
              },
            },
          },
        },
      },
    }
    expect(() => analyze(doc)).not.toThrow()
  })

  it('白名单条目失效（端点 data 已解析出形状）当场报错，等人删除', () => {
    const doc = {
      ...schemaDoc({
        Env: {
          type: 'object',
          properties: { data: { type: 'string' } },
          required: ['data'],
        },
      }),
      paths: {
        '/api/device-info/realtime/{deviceId}': {
          get: {
            responses: {
              200: {
                content: {
                  'application/json': { schema: { $ref: '#/components/schemas/Env' } },
                },
              },
            },
          },
        },
      },
    }
    expect(() => analyze(doc)).toThrowError(ContractGenError)
    expect(() => analyze(doc)).toThrowError(/白名单条目失去存在理由/)
  })

  it('写端点挂无 data 信封（ApiResult）不报错也不产守卫', () => {
    const doc = {
      ...schemaDoc({
        BareResult: {
          type: 'object',
          properties: { success: { type: 'boolean' }, message: { type: 'string' } },
          required: ['success', 'message'],
        },
      }),
      paths: {
        '/api/plots/{id}': {
          put: {
            responses: {
              200: {
                content: {
                  'application/json': { schema: { $ref: '#/components/schemas/BareResult' } },
                },
              },
            },
          },
        },
      },
    }
    expect(() => analyze(doc)).not.toThrow()
    expect(analyze(doc).entryGuards).toHaveLength(0)
  })

  it('写端点只声明 204（无 200 档）不报错也不产守卫', () => {
    const doc = {
      ...schemaDoc({}),
      paths: { '/api/auth/csrf': { get: { responses: { 204: {} } } } },
    }
    expect(() => analyze(doc)).not.toThrow()
  })

  it('GET 挂无 data 信封（ApiResult）一律拦下：读端点不该没有载荷', () => {
    const doc = {
      ...schemaDoc({
        BareResult: {
          type: 'object',
          properties: { success: { type: 'boolean' }, message: { type: 'string' } },
          required: ['success', 'message'],
        },
      }),
      paths: {
        '/api/plots': {
          get: {
            responses: {
              200: {
                content: {
                  'application/json': { schema: { $ref: '#/components/schemas/BareResult' } },
                },
              },
            },
          },
        },
      },
    }
    expect(() => analyze(doc)).toThrowError(ContractGenError)
    expect(() => analyze(doc)).toThrowError(/没有 data 属性/)
  })

  it('媒体类型带参数（application/json; charset=utf-8）仍按 JSON 信封解出守卫', () => {
    const doc = docWith200Content({
      'application/json; charset=utf-8': { schema: { $ref: '#/components/schemas/Env' } },
    })
    expect(analyze(doc).entryGuards.map((g) => g.path)).toEqual(['/api/plots'])
  })
})

describe('产物次序与形参名不随环境漂', () => {
  const envDoc = (schemas, paths) => ({
    ...schemaDoc({
      Env: {
        type: 'object',
        properties: { data: { type: 'string' } },
        required: ['data'],
      },
      ...schemas,
    }),
    paths,
  })
  const getDoc = () => ({
    get: {
      responses: {
        200: {
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Env' } } },
        },
      },
    },
  })

  /** GET 端点的 data 写成内联形状（不经具名 schema）：入口守卫必须整棵就地展开 */
  const inlineDataDoc = (data) => ({
    ...schemaDoc({ Env: { type: 'object', properties: { data }, required: ['data'] } }),
    paths: { '/api/plots': { get: getDoc().get } },
  })

  it('入口守卫按码点序排列：`-` 先于 `{`，不经 ICU 的区域规则', () => {
    // localeCompare 把标点当可变权重，`/api/documents/cc-targets` 与 `/api/documents/{id}` 的
    // 先后随宿主 ICU 版本变——同一文档在两台机器排出两种次序，freshness 门就是伪红
    const doc = envDoc(
      {},
      {
        '/api/plots/{id}': getDoc(),
        '/api/plots/cc-targets': getDoc(),
      },
    )
    const out = emitAll(analyze(doc)).get('guards/archives.guards.ts')
    const kebab = out.indexOf('export function isPlotsCcTargetsData')
    const byId = out.indexOf('export function isPlotsByIdData')
    expect(kebab).toBeGreaterThanOrEqual(0)
    expect(byId).toBeGreaterThan(kebab)
  })

  it('嵌套数组的形参改名不动字面量里的 x', () => {
    // 旧实现把内层表达式里的 `x` 全文替换成形参名，于是 `x === "x"` 被连字面量一起改成
    // `x1 === "x1"`——守卫从此放过错误档位。形参名现在自深度派生并作为取值变量传下去
    const doc = inlineDataDoc({
      type: 'array',
      items: { type: 'array', items: { type: 'string', enum: ['x', 'y'] } },
    })
    const out = emitAll(analyze(doc)).get('guards/archives.guards.ts')
    expect(out).toContain('every((x1) => (x1 === "x" || x1 === "y"))')
    expect(out).not.toContain('"x1"')
  })
})
