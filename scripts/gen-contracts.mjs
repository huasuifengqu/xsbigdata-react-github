// 契约层"生成单源"管线：以 server/XsBigData.Api/obj/XsBigData.Api.json（后端构建期刷新的 OpenAPI 文档）
// 为唯一输入，产两类入库产物到 shared/src/api/contracts/（双端经 @shared 消费）：
//   1) 类型层 schema.d.ts —— 本脚本自研 emitter 遍历 components.schemas，出 components["schemas"]
//      索引类型（属性与数组一律 readonly）。只出 schemas 段：paths/webhooks/$defs/operations
//      在全仓零消费（消费点只有 guards 的 `import type { components }`），复刻它们等于让每次
//      端点改动在契约产物里刷出上千行无人读的排版 diff；
//   2) 运行时守卫 guards/*.ts —— 本脚本自研 emitter 遍历响应 schema 树，发出嵌套的 `v is T` 谓词
//      （$ref 递归 / nullable 联合 / enum / array / record / oneOf 全覆盖），按域分模块，
//      让 rolldown 把守卫切成按需 chunk（装载点见 src/api/schemas-loader.ts）。
// 守卫的返回类型经 _narrow.ts 的 Narrowed 投影类型层产物：把 STJ 导出器对整数的保守口径
// （int32/int64/double/decimal 一律导成 `number | string`）收窄回运行期真实形状 number，
// 与手写时代的 z.number() 校验语义对齐——守卫因此对"数字字段跑出字符串"同样报警。
// 可重复执行（幂等）：产物全部由输入确定，跑两遍逐字节 diff 为零才落盘（防呆自检），
// 已是最新内容的文件原样跳过，guards/ 里不再被本脚本承认的残留文件就地删除。
// 分层：analyze(doc) 与 emitAll(analysis) 都是纯函数（不碰 fs、不改入参、不变量违约抛错），
// 落盘与退出码只在 main() 里，且由 import.meta.main 守卫——生成链因此可被测试直接 import
// 驱动，渲染形状由 scripts/gen-contracts.test.mjs 用夹具文档逐字节钉住（历史上这份产物由
// openapi-typescript CLI 生成，改自研时以 CLI 输出为 oracle 双向比对，那套判据需要长期有人守）。
// 用法：npm run contracts（或 node scripts/gen-contracts.mjs）
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DOC_PATH = join(ROOT, 'server', 'XsBigData.Api', 'obj', 'XsBigData.Api.json')
const CONTRACTS_DIR = join(ROOT, 'shared', 'src', 'api', 'contracts')
const GUARDS_DIR = join(CONTRACTS_DIR, 'guards')

/** 域清单与模块切分（common = 被多个域的响应闭包共享的 schema 单独成块）。
 * 顺序即输出顺序，固定排序保证产物逐字节稳定。域 = 前端 api 文件/守卫 chunk 的切分口径：
 * system=用户/角色/菜单/审计/设置，archives=基地/地块，devices=七类设备台账与告警事件，
 * etl=ETL 治理/隔离区/数据质量，screen=大屏(产业/设备/电力/统计/天气)，portal=门户用户侧，
 * portal-admin=门户管理侧（与 portal 分开切 chunk：两端各自懒加载自己的域） */
const DOMAIN_MODULES = [
  'common',
  'auth',
  'system',
  'archives',
  'devices',
  'census',
  'etl',
  'screen',
  'portal',
  'portal-admin',
]

/** 前端消费的域（守卫 chunk 只按这些域切分）；返回非 JSON 信封的路径（文件流/验证码）不在内 */
function domainOfPath(path) {
  const exactOrPrefix = (base) => path === base || path.startsWith(`${base}/`)
  if (exactOrPrefix('/api/auth')) return 'auth'
  if (
    exactOrPrefix('/api/users') ||
    exactOrPrefix('/api/roles') ||
    exactOrPrefix('/api/menus') ||
    exactOrPrefix('/api/audit-logs') ||
    exactOrPrefix('/api/settings')
  )
    return 'system'
  if (exactOrPrefix('/api/bases') || exactOrPrefix('/api/plots')) return 'archives'
  if (
    exactOrPrefix('/api/sensors') ||
    exactOrPrefix('/api/cameras') ||
    exactOrPrefix('/api/dvrs') ||
    exactOrPrefix('/api/comms') ||
    exactOrPrefix('/api/controllers') ||
    exactOrPrefix('/api/device-classes') ||
    exactOrPrefix('/api/device-models') ||
    exactOrPrefix('/api/sensor-readings') ||
    exactOrPrefix('/api/alert-events') ||
    exactOrPrefix('/api/machinery') ||
    exactOrPrefix('/api/device-info')
  )
    return 'devices'
  if (exactOrPrefix('/api/census')) return 'census'
  if (
    exactOrPrefix('/api/etl-governance') ||
    exactOrPrefix('/api/quarantine') ||
    exactOrPrefix('/api/data-quality')
  )
    return 'etl'
  if (
    exactOrPrefix('/api/device-screen') ||
    exactOrPrefix('/api/industry-screen') ||
    exactOrPrefix('/api/power') ||
    exactOrPrefix('/api/statistics') ||
    exactOrPrefix('/api/weather')
  )
    return 'screen'
  if (exactOrPrefix('/api/portal-admin')) return 'portal-admin'
  if (exactOrPrefix('/api/portal')) return 'portal'
  return null
}

/** 信封 data 语义性可空的白名单：这些端点 success=true 时合法回 data:null，
 * 其余读端点 success=true 却回 null 一律按漂移拦下（信封泛型对引用类型的 oneOf[null,T]
 * 是导出器通用形状，不是端点语义）。清单按实况维护：新增可空载荷端点时先在此登记再改消费侧 */
const NULLABLE_DATA_ENDPOINTS = new Set([])

/** 不透明 data 的端点白名单：载荷是上游第三方 JSON 的透传（data 导出成空模式
 * `JsonElement`，没有任何形状约束），守卫只能恒真。其余域内 JSON 端点解析出空模式一律
 * 当场失败——那是"匿名 object 载荷"回流的信号，类型层只会得到 unknown、服务端改字段零红灯。
 * 清单按实况维护：新增透传端点先在此登记；端点补出真实形状后删除条目（生成期会核对）。 */
const OPAQUE_DATA_ENDPOINTS = new Set([
  '/api/device-info/realtime/{deviceId}',
  '/api/device-info/history/{deviceId}',
  '/api/device-info/warnings/{deviceId}',
])

/**
 * 属性在场宽容的白名单：文档把这些属性列为 required（后端 record 逐键构造，null 恒序列化），
 * 但页面用例依赖"键可缺省"的历史口径（页面测试不可动）：HomeSummary 的分支式 fixture
 * （管理员只给 stats、业务用户只给 recentDocuments）；AdminHomeStats 的"未映射键回落原文"
 * 用例（给未知统计键、缺既知键，钉展示层兜底而非守卫语义）。守卫对白名单字段降为
 * "可缺省、在场仍核形状"——值级漂移（错型/枚举越档）照样拦下，只放宽"整个键缺席"这一档；
 * 视图类型同步把这批字段改成可选，保持谓词与类型同侧。
 */
const PRESENCE_LOOSE = {}

/** openapi 暂缺枚举标注、由本表兜底的枚举档位（键 = 枚举名，值 = 档位清单，输出到 enums.ts）。
 * 收录标准：该档位清单是后端真实承认的取值面，只是契约文档里还没有 enum 标注——
 * 后端补标注（schema 或参数级 enum）后即删除对应条目，改由文档直出。
 * TODO(backend)：GET/PUT /api/documents 等端点的 category 查询参数在文档里只标了
 * `type: string`，合法档位（official=公文 / workorder=12345 工单，见 DocumentEndpoints.cs
 * 的 TryParseCategory）没有落成 enum 标注；给参数补上 enum 后删除本条。
 * 注意它与实体枚举 DocumentCategory（official/workOrder12345，响应侧序列化档）是两套词汇：
 * 参数档是 URL 约定，不随后端枚举改名走，故不能拿 DocumentCategory 顶替。 */
const ENUM_FALLBACKS = {}

/** 生成期不变量违约：抛错而不是 process.exit——本文件的纯函数面（analyze/emitAll）要能被
 * 测试直接 import 驱动，exit 会把跑测试的进程一起带走 */
export class ContractGenError extends Error {}

const fail = (msg) => {
  throw new ContractGenError(msg)
}

// ---------------------------------------------------------------------------
// 输入解析：文档 → 派生索引（纯函数层：不碰 fs，不改动入参）
// ---------------------------------------------------------------------------

/** 两层 emitter 真正读取的 schema 关键字（类型层渲染 + 守卫层谓词 + JSDoc 注记） */
const SCHEMA_KEYS_HANDLED = new Set([
  '$ref',
  'type',
  'enum',
  'items',
  'additionalProperties',
  'properties',
  'required',
  'oneOf',
  'anyOf',
  'allOf',
  'const',
  'nullable',
  'readOnly',
  'writeOnly',
  'title',
  'summary',
  'description',
  'format',
  'deprecated',
  'default',
  'example',
  'examples',
])

/** 值域约束：类型不表达它，响应守卫也不核它（表单侧长度/正则由 src/schema 的 valibot 承担，
 * 与后端 OaFieldLimits 同源），出现在 schema 位置属合法忽略 */
const SCHEMA_KEYS_IGNORED = new Set([
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minProperties',
  'maxProperties',
])

/** schema 位置上出现两表之外的关键字 = 文档来了 emitter 没实现的形状，当场报错。
 * 静默跳过是最坏的处置：少渲染一条 patternProperties 索引签名，产出的是一份看着合理、
 * 实则与文档不符的类型，而 CI freshness 只会把这份错产物当"新产物"收下。
 * x-* 前缀放行：厂商注记（如 x-enum-varnames）不承载形状语义 */
function checkSchemaKeys(node, at) {
  if (node === true || node === false) return // 布尔档：additionalProperties: true/false
  if (!node || typeof node !== 'object' || Array.isArray(node)) return
  for (const key of Object.keys(node)) {
    if (SCHEMA_KEYS_HANDLED.has(key) || SCHEMA_KEYS_IGNORED.has(key) || key.startsWith('x-'))
      continue
    fail(
      `schema 位置 ${at} 出现 emitter 未覆盖的关键字 ${key}——先补渲染与谓词语义再入库，不接受静默降档`,
    )
  }
  // $ref 只认 components.schemas 段内引用：段外引用（#/components/parameters/X 之类）在
  // refName 眼里等于没有，会被渲染成 unknown——那是"看着合理、实则与文档不符"的产物，当场拦下
  if (typeof node.$ref === 'string' && !node.$ref.startsWith('#/components/schemas/'))
    fail(
      `schema 位置 ${at} 的 $ref 不是 components.schemas 段内引用（${node.$ref}）——先补跨段解析再入库`,
    )
  if (node.items) checkSchemaKeys(node.items, `${at}/items`)
  if (node.additionalProperties && typeof node.additionalProperties === 'object')
    checkSchemaKeys(node.additionalProperties, `${at}/additionalProperties`)
  for (const [k, v] of Object.entries(node.properties ?? {}))
    checkSchemaKeys(v, `${at}/properties/${k}`)
  for (const branch of ['oneOf', 'anyOf', 'allOf'])
    (node[branch] ?? []).forEach((v, i) => checkSchemaKeys(v, `${at}/${branch}[${i}]`))
}

const refName = (node) =>
  typeof node?.$ref === 'string' && node.$ref.startsWith('#/components/schemas/')
    ? node.$ref.slice('#/components/schemas/'.length)
    : null

/** 域内端点 200 档的信封解包：回信封 schema 的 data 属性 schema；非 JSON（文件流/图片）端点回 null。
 * JSON 200 却解不出信封 data 一律当场失败——静默跳过等于把"这条路径的载荷活在单源体系之外"收成长期
 * 存量：类型层无别名、守卫不核、服务端改字段名零红灯，而 CI 的 freshness 门只会把少了守卫的产物当
 * "合理的新产物"收下。档位声明与运行期写出的一致性另有 NKY_OA.Tests 的端点遍历测试在 CI 侧钉住。 */
function envelopeDataSchema(path, method, responses, schemas) {
  const ok = responses?.['200'] ?? responses?.default
  // 204 等无 200 档的端点（/api/auth/csrf 引导）：没有响应体就没有契约面，无守卫可发
  if (!ok) return null
  const content = ok.content ?? {}
  // 媒体类型可能带参数（image/svg+xml; charset=utf-8 形状）
  const jsonKey = Object.keys(content).find((t) => t.split(';')[0].trim() === 'application/json')
  if (!jsonKey) {
    // 只挂非 JSON 媒体类型 = 文件流端点（附件下载、验证码图片、文档直出）：
    // 成功档不走信封是 ApiResponse.cs 摘要写明的设计，属合法存量
    if (Object.keys(content).length > 0) return null
    fail(
      `${method.toUpperCase()} ${path} 的 200 档没有任何响应体——域内端点要么声明 ApiResponse<T> 信封（.ProducesEnvelope<T>()），要么声明文件流媒体类型`,
    )
  }
  const schema = content[jsonKey].schema
  const envName = refName(schema)
  if (!envName)
    fail(
      `${method.toUpperCase()} ${path} 的 200 JSON 响应不是信封 $ref（实得 ${JSON.stringify(schema)}）——改 .ProducesEnvelope<T>()，别让响应载荷绕开契约单源`,
    )
  const env = schemas[envName]
  if (!env) fail(`信封 schema ${envName} 在 components 里不存在`)
  const data = env.properties?.data
  if (!data) {
    // ApiResult（{success,message}，无 data）信封：无载荷写操作的真实档位——没有 data 就没有
    // 行类型/守卫可发，放行。GET 挂它则可疑：读端点不该没有载荷，当场拦下等人判定
    const isBareResult = env.properties?.success && env.properties?.message && !env.properties?.data
    if (isBareResult && method !== 'get') return null
    fail(
      `信封 schema ${envName}（${method.toUpperCase()} ${path}）没有 data 属性——GET 必须走 ApiResponse<T>（.ProducesEnvelope<T>()），先核对端点档位`,
    )
  }
  return data
}

/** 从 data schema 出发的 $ref 传递闭包（含嵌套 items/additionalProperties/oneOf/anyOf/allOf） */
function closureOf(root, schemas) {
  const out = new Set()
  const visit = (node) => {
    if (!node || typeof node !== 'object') return
    const name = refName(node)
    if (name) {
      if (out.has(name)) return
      if (!schemas[name]) fail(`$ref 指向不存在的 schema：${name}`)
      out.add(name)
      visit(schemas[name])
      return
    }
    // 联合标量类型（type: [...]）不携带引用，无需单独下钻
    for (const key of ['items', 'additionalProperties']) if (node[key]) visit(node[key])
    for (const key of ['oneOf', 'anyOf', 'allOf']) for (const sub of node[key] ?? []) visit(sub)
    for (const sub of Object.values(node.properties ?? {})) visit(sub)
  }
  visit(root)
  return out
}

const pascal = (seg) =>
  seg
    .replace(/^\{|\}$/g, '')
    .split('-')
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join('')

/**
 * 文档 → 发射器需要的全部派生索引：schema 表、GET 端点入口守卫表、schema 落位判据。
 * 纯函数——同一份文档进两次必得同一份输出，且不写回入参（入库测试据此钉住"无隐藏状态"）。
 * @param {object} doc 解析后的 OpenAPI 文档
 */
export function analyze(doc) {
  const schemas = doc.components?.schemas
  if (!schemas)
    fail(
      'XsBigData.Api.json 缺少 components.schemas——文档生成器产物形状变了，先核对后端契约文档管线',
    )
  for (const [name, s] of Object.entries(schemas)) checkSchemaKeys(s, name)

  /** schema → 域集合。guardDomains 只看 GET（读路径守卫的覆盖面），typeDomains 看全部方法
   * （写路径响应如 DocumentCreated 也要出类型别名供域文件 re-export） */
  const guardDomainsBySchema = new Map()
  const typeDomainsBySchema = new Map()
  /** GET 端点的入口守卫：路径派生名 → data schema（域内各域函数按端点取用） */
  const entryGuards = []
  const entryGuardNames = new Set()

  for (const [path, pathItem] of Object.entries(doc.paths)) {
    for (const [method, op] of Object.entries(pathItem)) {
      if (!['get', 'post', 'put', 'delete'].includes(method)) continue
      const domain = domainOfPath(path)
      if (!domain) continue
      const data = envelopeDataSchema(path, method, op.responses, schemas)
      if (!data) continue // 文件流端点：上面的解包已确认它声明的是非 JSON 媒体类型
      // JSON 响应必须有形状：data 解析成空模式（未知 shape 的匿名载荷）只允许登记在
      // OPAQUE_DATA_ENDPOINTS 的第三方透传端点上，其余一律拦下——否则这条端点整段
      // 活在契约单源之外，后端改字段前端零红灯
      if (isOpaqueData(data, schemas) && !OPAQUE_DATA_ENDPOINTS.has(path))
        fail(
          `GET/POST/PUT/DELETE ${path} 的 data 载荷没有任何形状约束（空模式/JsonElement 透传）——JSON 响应必须有 schema，确属第三方透传端点时登记 OPAQUE_DATA_ENDPOINTS 白名单`,
        )
      for (const name of closureOf(data, schemas)) {
        const t = typeDomainsBySchema.get(name) ?? new Set()
        t.add(domain)
        typeDomainsBySchema.set(name, t)
        if (method === 'get') {
          const g = guardDomainsBySchema.get(name) ?? new Set()
          g.add(domain)
          guardDomainsBySchema.set(name, g)
        }
      }
      if (method === 'get') {
        // 空模式 data（JsonElement 透传 / ApiResponse<object> 匿名载荷）：没有可核形状，
        // 入口守卫退化为恒真即噪音，不产（载荷在契约里仍以类型 unknown 留档）
        if (isEmptySchema(data)) continue
        // 入口守卫名从路径派生（无 operationId 可依）：{param} 归一为 By<Param>，kebab 段转 Pascal
        const name =
          'is' +
          path
            .replace(/^\/api\//, '')
            .split('/')
            .map((seg) => (seg.startsWith('{') ? `By${pascal(seg)}` : pascal(seg)))
            .join('') +
          'Data'
        if (entryGuardNames.has(name))
          fail(`入口守卫名冲突：${name}（路径派生规则撞名，须扩充派生规则）`)
        entryGuardNames.add(name)
        entryGuards.push({
          path,
          domain,
          name,
          data,
          nullable: NULLABLE_DATA_ENDPOINTS.has(path),
        })
      }
    }
  }

  // 白名单防腐：端点仍在文档里、data 却已解析出形状（或不再是 JSON 信封）时，条目失去
  // 存在理由，当场报错等人删除——否则白名单会攒成一份"看着合理的合法豁免清单"
  for (const path of OPAQUE_DATA_ENDPOINTS) {
    const pathItem = doc.paths[path]
    if (!pathItem) continue // 端点已删：条目由人工清理，不在生成期判死
    const stillOpaque = Object.entries(pathItem).some(([method, op]) => {
      if (!['get', 'post', 'put', 'delete'].includes(method)) return false
      const data = envelopeDataSchema(path, method, op.responses, schemas)
      return !!data && isOpaqueData(data, schemas)
    })
    if (!stillOpaque)
      fail(
        `OPAQUE_DATA_ENDPOINTS 登记的 ${path} 端点 data 已解析出形状（或不再是 JSON 信封）——白名单条目失去存在理由，请人工核对后删除`,
      )
  }

  /** schema 落位：守卫域唯一 → 该域；类型域唯一 → 该域；多域共享 → common；
   * 无任何响应闭包引用（信封本体/请求体/文件流端点形状）→ null，不产任何代码——
   * 信封由 http 传输层解包、请求体由前端手写类型承载，都不在"响应契约"的守卫面上 */
  function moduleOf(name) {
    const g = guardDomainsBySchema.get(name)
    if (g?.size === 1) return [...g][0]
    const t = typeDomainsBySchema.get(name)
    if (t?.size === 1) return [...t][0]
    if (g || t) return 'common'
    return null
  }

  // 生成器硬性不变量：读闭包里的对象 schema 不允许"部分必填"（本仓后端未配
  // DefaultIgnoreCondition，null 恒序列化，属性要么缺席要么在场——部分必填意味着新形态，
  // 须人来判定守卫语义后放行）。两类豁免（缺省语义写在后端 record 上，守卫按可选属性处理）：
  // 带 default 的属性（如 PagedResult.PageSize=0 的"非分页构建路径未上报"缺省档）；
  // nullable 属性（如 MapPointRow 的 = null 可选位置参数——STJ 对它既不标 required 也不导
  // default，而本仓 null 恒序列化，运行期该键恒在场，守卫的可选处理只是随文档标注放宽）
  const isNullableProp = (p) =>
    p?.nullable === true ||
    (Array.isArray(p?.type) && p.type.includes('null')) ||
    (Array.isArray(p?.oneOf) && p.oneOf.some((m) => m?.type === 'null'))
  for (const name of guardDomainsBySchema.keys()) {
    const s = schemas[name]
    if (!s.properties || !s.required) continue
    const missing = Object.keys(s.properties).filter(
      (k) =>
        !s.required.includes(k) &&
        s.properties[k]?.default === undefined &&
        !isNullableProp(s.properties[k]),
    )
    if (missing.length)
      fail(
        `读闭包里的 schema ${name} 出现部分必填（无 default 而未列入 required：${missing.join(', ')}）——新形态，先人工判定守卫语义`,
      )
  }

  return { schemas, entryGuards, moduleOf, guardSchemas: guardDomainsBySchema }
}

// ---------------------------------------------------------------------------
// 守卫表达式 emitter
// ---------------------------------------------------------------------------

/** 数字联合收窄：STJ 导出器对 int32/int64/double/decimal 恒给 `…|string` 保守联合，
 * 运行期序列化却是 JSON number。含数字档 + 字符串档的联合在 emitter 层折叠为 number——
 * 守卫拒绝字符串数字、视图类型回 number，与手写 zod 的 z.number() 双侧同语义 */
function collapseNumericUnion(types, schema) {
  const hasNumber = types.includes('number') || types.includes('integer')
  const numericFormat =
    typeof schema.format === 'string' &&
    /^(int|uint)\d+$|^double$|^decimal$|^float$/.test(schema.format)
  if (!hasNumber || !types.includes('string') || !numericFormat) return types
  return types.filter((t) => t !== 'string')
}

/** 发出"值表达式满足该 schema"的布尔表达式。objects 只可能以具名 schema 出现（见下方不变量），
 * 故此处面对的 object 形状只有 record（additionalProperties） */
function emitCheck(schema, v, depth) {
  if (!schema || typeof schema !== 'object') fail('schema 节点缺失')
  const name = refName(schema)
  if (name) return `${isFnName(name)}(${v})`

  if (schema.enum) {
    // 枚举：字面量逐档全等（未知档位=false，即"后端加值而前端未跟进"在边界被拦下）
    const members = schema.enum.map((m) => `${v} === ${JSON.stringify(m)}`)
    return orNull(members.length === 1 ? members[0] : `(${members.join(' || ')})`, schema, v)
  }

  if (schema.oneOf || schema.anyOf) {
    const parts = (schema.oneOf ?? schema.anyOf).map((sub) => emitCheck(sub, v, depth))
    return orNull(parts.length === 1 ? parts[0] : `(${parts.join(' || ')})`, schema, v)
  }

  let types = Array.isArray(schema.type) ? [...schema.type] : schema.type ? [schema.type] : null
  if (!types && (schema.properties || schema.additionalProperties)) types = ['object']
  if (!types) return 'true' // 空模式 {}：信封 data 无形状约束（非信封读路径不产出它）

  if (types.includes('null') || schema.nullable === true) {
    const rest = collapseNumericUnion(
      types.filter((t) => t !== 'null'),
      schema,
    )
    if (!rest.length) return `${v} === null` // 纯 null 档：void 信封 data，恒为 null
    const restExpr =
      rest.length === 1
        ? emitAtomic(rest[0], schema, v, depth)
        : emitCheck({ ...schema, type: rest, nullable: false }, v, depth)
    return `(${v} === null || ${restExpr})`
  }
  const collapsed = collapseNumericUnion(types, schema)
  if (collapsed.length === 1) return emitAtomic(collapsed[0], schema, v, depth)
  // 多标量联合（数字联合已折叠，剩余如纯 string|number 的罕见形状）：逐档 OR
  return `(${collapsed.map((t) => emitAtomic(t, { ...schema, format: undefined }, v, depth)).join(' || ')})`
}

/** 类型层的 nullable 档在守卫侧的同档：谓词放过 null，否则类型说可空而边界把 null 拦成漂移，
 * 两侧就互相说谎（null 已由 type 联合/oneOf 表达时走的是各自分支，不经这里） */
const orNull = (expr, schema, v) => (schema.nullable === true ? `(${expr} || ${v} === null)` : expr)

function emitAtomic(type, schema, v, depth) {
  switch (type) {
    case 'string':
      return `typeof ${v} === 'string'`
    case 'boolean':
      return `typeof ${v} === 'boolean'`
    case 'number':
    case 'integer':
      // 整数档不再收 Number.isInteger：手写 zod 时代即 z.number()（STJ 也不会把整数写成小数）
      return `typeof ${v} === 'number'`
    case 'array': {
      const param = elementParam(depth)
      const item = emitCheck(schema.items ?? {}, param, depth + 1)
      return `(Array.isArray(${v}) && ${v}.every(${everyCallback(param, item)}))`
    }
    case 'object': {
      if (!schema.additionalProperties)
        fail(
          `读闭包里出现内联 object 模式（无 additionalProperties）——emitter 未覆盖，请为它补形状处理：${JSON.stringify(schema).slice(0, 120)}`,
        )
      const param = elementParam(depth)
      const val = emitCheck(schema.additionalProperties, param, depth + 1)
      return `(typeof ${v} === 'object' && ${v} !== null && !Array.isArray(${v}) && Object.values(${v}).every(${everyCallback(param, val)}))`
    }
    default:
      fail(`未支持的 schema 类型档：${type}`)
  }
}

/** 逐层加深的形参名：depth 0 的元素用 `x`，更深一档用 `x1`/`x2`…，闭包不互相遮蔽 */
function elementParam(depth) {
  return `x${depth > 0 ? depth : ''}`
}

/** Array.every 的回调：内层判断只是一次具名守卫调用时直接把守卫当方法引用传递（少一层箭头），
 * 否则包箭头。形参名自 depth 派生并作为取值变量传进 emitCheck，不做文本替换——
 * 把 `\bx\b` 换成形参名会连字面量里的 `x` 一起改掉（枚举恰有 "x" 档时守卫静默变错误形状） */
function everyCallback(param, expr) {
  const m = /^(is[A-Za-z0-9]+)\((.+)\)$/.exec(expr)
  if (m && m[2] === param) return m[1]
  return `(${param}) => ${expr}`
}

const isFnName = (key) => `is${key}`

/** 空模式 {}（无类型/无属性/无枚举/无引用）：JSON Schema 语义是"任意值"。
 * 本仓唯一来源是第三方代理端点的 JsonElement 透传与 ApiResponse<object> 匿名载荷 */
const isEmptySchema = (s) =>
  !s.enum &&
  !s.properties &&
  !s.additionalProperties &&
  !s.type &&
  !s.oneOf &&
  !s.anyOf &&
  !s.allOf &&
  !refName(s)

/** data 载荷解析到空模式（含经 $ref 指向空 schema 的档，如 STJ 导出的 JsonElement `{}`）：
 * 值域是任意 JSON，没有可核形状。环引用按已访问集合截断，防相互引用的空模式死循环 */
function isOpaqueData(node, schemas, seen = new Set()) {
  if (!node || typeof node !== 'object') return false
  if (isEmptySchema(node)) return true
  const name = refName(node)
  if (!name || seen.has(name)) return false
  seen.add(name)
  return isOpaqueData(schemas[name], schemas, seen)
}

/** 码点序比较，即 Array.prototype.sort 无参时的判据。产物里的次序一律用它而不用 localeCompare：
 * 后者走 ICU 区域规则，`-`/`/` 与大小写的相对次序会随宿主 ICU 版本变，而排序对象全是 ASCII
 * 域名与路径——换码点序零成本消除"同一文档在两台 CI 上排出两种顺序"的 freshness 伪红 */
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/** 具名对象 schema 的守卫函数体：全部属性按"在场 + 形状"核查（后端 null 恒序列化，
 * 缺席即漂移；undefined 与缺席同判，与手写 zod 的非 optional 语义一致） */
function emitObjectGuard(name, schema) {
  const props = Object.entries(schema.properties ?? {})
  if (!props.length) fail(`schema ${name} 声明为 object 却没有任何属性——emitter 未覆盖`)
  const loose = PRESENCE_LOOSE[name] ?? []
  const lines = props.map(([key, sub]) => {
    if (!/^[A-Za-z_$][\w$]*$/.test(key))
      fail(`schema ${name} 的属性名 ${key} 不是合法标识符，须扩展取值形态`)
    const optional =
      loose.includes(key) || (schema.required ? !schema.required.includes(key) : false)
    const check = emitCheck(sub, `o.${key}`, 0)
    return optional ? `    (o.${key} === undefined || ${check})` : `    ${check}`
  })
  return [
    `export function ${isFnName(name)}(v: unknown): v is Narrowed<Schemas['${name}']> {`,
    `  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false`,
    `  const o = v as Record<string, unknown>`,
    `  return (`,
    lines.join(' &&\n'),
    `  )`,
    `}`,
  ].join('\n')
}

function emitSchemaGuard(name, schemas) {
  const s = schemas[name]
  if (isEmptySchema(s)) {
    // 空模式 {}（无类型/无属性/无枚举）：JSON Schema 语义是"任意值"——本仓唯一来源是
    // 第三方代理端点的 JsonElement 透传载荷，运行期本来就是任意 JSON，守卫只能透传；
    // 类型别名同档直出 unknown（Narrowed<unknown> 会递归爆深，见 buildGuardModule 同款处理）
    return `export function ${isFnName(name)}(_v: unknown): _v is unknown {
  return true
}`
  }
  if (s.enum) {
    // 枚举守卫：逐档全等，未知档位返回 false（后端加值而前端未跟进时在边界拦下，
    // 与手写 zod 的 z.enum 语义一致）
    const checks = s.enum.map((m) => `v === ${JSON.stringify(m)}`).join(' || ')
    return `export function ${isFnName(name)}(v: unknown): v is Narrowed<Schemas['${name}']> {\n  return ${checks}\n}`
  }
  if (s.properties || s.additionalProperties) return emitObjectGuard(name, s)
  fail(`schema ${name} 不是 enum/object 形状，emitter 未覆盖：${JSON.stringify(s).slice(0, 120)}`)
}

// ---------------------------------------------------------------------------
// 枚举单源 emitter（enums.ts）
// ---------------------------------------------------------------------------

/** 枚举单源模块：components.schemas 里的全部枚举 schema + ENUM_FALLBACKS 兜底条目，
 * 逐个发 `XxxValues` 只读字面量元组与从中取档的联合类型。前端手写的枚举镜像联合
 * （utils/status 等）一律改从这里 re-export——后端加档时本文件随契约文档刷新，
 * 消费侧的 Record 穷尽映射表当场编译报错，枚举同步不再靠人记。
 * 与守卫面的关系：guards/*.guards.ts 的枚举谓词（isTaskType 等）和本文件的 Values 数组
 * 派生自同一份文档的同一条 enum，一致性由生成单源本身保证；产物基线由
 * scripts/gen-contracts.test.mjs 的夹具用例逐字节钉住，文档/产物漂移经
 * npm run contracts:check 的新鲜度闸拦下。 */
function buildEnumsModule(schemas) {
  const documented = Object.keys(schemas).filter((n) => schemas[n].enum)
  for (const name of Object.keys(ENUM_FALLBACKS)) {
    if (schemas[name])
      fail(
        `components.schemas 里已存在同名 schema：${name}——ENUM_FALLBACKS 兜底条目失去存在理由，请人工核对后删除`,
      )
  }
  const names = [...documented, ...Object.keys(ENUM_FALLBACKS)].sort()
  // 无枚举文档（生成器夹具的最小形状）跳过本文件而非报错：枚举单源的异常态是
  // "真实文档一枚举都没有"，那说明响应闭包全空，入口守卫表会先一步暴露

  const out = [
    GENERATED_HEADER(
      '枚举单源：components.schemas 全部枚举 schema（外加生成器 ENUM_FALLBACKS 兜底条目）的档位清单与联合类型。',
    ),
    '/** 后端 C# 枚举经 JsonStringEnumConverter（无命名策略）按 .NET 枚举名 PascalCase 直出，',
    ' * 档位清单以此处为准；消费侧 Record<枚举, …> 穷尽映射表随新增档位自动编译报错。',
    ' * 标注“兜底”的条目来自生成器 ENUM_FALLBACKS（openapi 暂缺该取值面的 enum 标注），',
    ' * 后端补标注后即回归文档直出。 */',
  ]
  if (!names.length) return null
  for (const name of names) {
    const fallback = !schemas[name]?.enum
    const values = fallback ? ENUM_FALLBACKS[name] : schemas[name].enum
    if (!Array.isArray(values) || !values.length) fail(`枚举 ${name} 的档位清单为空`)
    for (const m of values)
      if (typeof m !== 'string')
        fail(
          `枚举 ${name} 出现非字符串档位 ${JSON.stringify(m)}——本表只承载 camelCase 字符串档（JsonStringEnumConverter 口径），先核对后端序列化配置`,
        )
    if (new Set(values).size !== values.length) fail(`枚举 ${name} 的档位清单有重复项`)
    out.push('')
    const desc = fallback
      ? '兜底档位：openapi 暂缺该取值面的 enum 标注，清单来自生成器 ENUM_FALLBACKS（后端补标注后本条回归文档直出）'
      : schemas[name].description
    if (desc) out.push(`/** ${String(desc).replaceAll(/\s+/g, ' ').trim()} */`)
    out.push(
      `export const ${name}Values = [${values.map((m) => JSON.stringify(m)).join(', ')}] as const`,
    )
    out.push('')
    out.push(`export type ${name} = (typeof ${name}Values)[number]`)
  }
  return `${out.join('\n')}\n`
}

// ---------------------------------------------------------------------------
// 文件内容拼装
// ---------------------------------------------------------------------------

const GENERATED_HEADER = (what) =>
  `// 生成产物勿手改 —— 由 \`npm run contracts\`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。\n// ${what}\n`

const NARROW_TS = [
  GENERATED_HEADER('视图层窄化助手：所有域 guards 模块的 type 导出都经 Narrowed 投影类型层产物。'),
  '',
  '/** STJ 的 OpenAPI 导出器把 int32/int64/double/decimal 一律导成 `number | string` 保守联合',
  ' * （防 IEEE-754 精度损失），而本仓运行期序列化恒为 JSON number（未开数字转字符串）。',
  ' * 叶子处把该联合收窄回 number，与手写时代的 z.number() 类型口径一致；',
  ' * 纯 string / string|null 等不含数字档的联合原样保留。 */',
  'export type NormNum<T> = [number] extends [T] ? Exclude<T, string> : T',
  '',
  '/** 深度窄化：对象是同态映射，readonly 属性修饰自动保留，`-?` 把类型层对"未声明 required 的',
  ' * 实体 schema"给出的可选属性收回必填（后端未配 DefaultIgnoreCondition，null 恒序列化，',
  ' * 响应属性运行期一律在场）；叶子走 NormNum。数组投影成**可变**数组：视图类型要流入',
  ' * useState/antd dataSource 等可变槽位（手写时代即如此），只读纪律由类型层',
  ' * （schema.d.ts 的 readonly 产物）承担，不在视图层复述。',
  ' * 判档一律用 [T] 元组形式关掉分布律：number|string 必须作为整份联合送进 NormNum',
  ' * 才能判出"含数字档"，逐成员分布会把 string 档原样放行，收窄就此失效。',
  ' * `X | null` 形的属性（可空对象/数组）先剥 null 档、窄化其余、再拼回——',
  ' * 不剥的话整份联合进不了数组/对象分支，可空字段的内层就原样漏过。 */',
  'export type Narrowed<T> =',
  '  [T] extends [readonly (infer U)[]] ? Narrowed<U>[] :',
  '  [null] extends [T] ? Narrowed<Exclude<T, null>> | null :',
  '  [T] extends [object] ? { [K in keyof T]-?: Narrowed<T[K]> } :',
  '  NormNum<T>',
  '',
  '/** 在场宽容视图：O 指定的字段改成可缺省（键类型由生成器按字段 schema 展开，跨 schema',
  ' * 的引用走各模块别名——别名自身的在场宽容随引用传递），其余字段保持 Narrowed 形状。',
  ' * 仅供生成器的 presence-loose 白名单使用——守卫对这些字段放过"整个键缺席"，视图类型',
  ' * 必须同侧放宽，谓词与类型才不互相说谎。键映射的分支仍是同态映射，',
  ' * 非 O 字段的 readonly 修饰原样保留。 */',
  'export type Loose<T, O> = {',
  '  [K2 in keyof T as K2 extends keyof O ? never : K2]-?: T[K2]',
  '} & {',
  '  [K2 in keyof O]?: O[K2]',
  '}',
  '',
].join('\n')

function buildGuardModule(mod, { schemas, entryGuards, moduleOf, guardSchemas }) {
  const schemaNames = Object.keys(schemas)
    .filter((n) => moduleOf(n) === mod)
    .sort()
  const isCommon = mod === 'common'
  // 本域引用到的、落位在其它模块的守卫（common 由各域静态引，域间互引同样成立）。
  // visited 挡 $ref 环（User ↔ UserDepartment 这类实体互指），否则深遍历爆栈
  const referenced = new Map()
  // 只收集本模块产物文本直接引用的守卫名：$ref 命中即记录并停——被引 schema 的内部嵌套
  // 由其 home 模块的守卫体负责（本模块只发 isX(v) 一层调用），穿进去收集只会发出未用 import
  // （MeResponse→navItems→MenuNode→MenuType 两跳跨域实证，TS6133）。内联结构
  // （数组/record/oneOf/properties）仍向下走：它们的守卫调用就地展开在本模块
  const collectRefs = (node) => {
    const name = refName(node)
    if (name) {
      const target = moduleOf(name)
      if (target && target !== mod) referenced.set(name, target)
      return
    }
    for (const key of ['items', 'additionalProperties']) if (node?.[key]) collectRefs(node[key])
    for (const key of ['oneOf', 'anyOf', 'allOf']) for (const s of node?.[key] ?? []) collectRefs(s)
    for (const s of Object.values(node?.properties ?? {})) collectRefs(s)
  }
  const bodies = []
  for (const name of schemaNames) {
    const s = schemas[name]
    // 守卫函数只发读闭包（GET 载荷及其 $ref 闭包）；写路径响应（登录结果/创建回执等）
    // 只出类型别名，运行期不核——守卫面与任务口径（列表/详情读路径）一致，chunk 也不养死代码
    if (!guardSchemas.has(name)) continue
    // 读闭包里的具名 schema 一律要发守卫：数组/标量档过去被静默跳过，而入口守卫照旧
    // `return isX(v)`——产物引用一个不存在的函数，要等 tsc 才炸。emitter 未覆盖就当场失败
    collectRefs(s)
    bodies.push(emitSchemaGuard(name, schemas))
  }
  const myEntries = entryGuards.filter((e) => e.domain === mod)
  for (const e of myEntries)
    collectRefs(e.nullable ? { oneOf: [{ type: 'null' }, e.data] } : e.data)

  // 入口谓词类型按名引用其它模块的 schema 视图类型（如 documents 的 cc-targets 谓词用
  // common 的 IdNameItem）——需补 import type。$ref 命中即记录并停：谓词对具名 schema 只出现
  // 名字本身，其内部嵌套引用随该名字的类型定义一并可见，递归进去只会发出未用 import
  const typesReferenced = new Map()
  const collectTypeRefs = (node, visited) => {
    const name = refName(node)
    if (name) {
      const target = moduleOf(name)
      if (target && target !== mod) {
        const set = typesReferenced.get(target) ?? new Set()
        set.add(name)
        typesReferenced.set(target, set)
      }
      return
    }
    for (const key of ['items', 'additionalProperties'])
      if (node?.[key]) collectTypeRefs(node[key], visited)
    for (const key of ['oneOf', 'anyOf', 'allOf'])
      for (const s of node?.[key] ?? []) collectTypeRefs(s, visited)
    for (const s of Object.values(node?.properties ?? {})) collectTypeRefs(s, visited)
  }
  for (const e of myEntries)
    collectTypeRefs(e.nullable ? { oneOf: [{ type: 'null' }, e.data] } : e.data, new Set())

  // 在场宽容（PRESENCE_LOOSE）视图的 O 分支：字段类型按字段 schema 结构化展开（$ref 走别名名
  // ——别名自带在场宽容，嵌套宽容随引用传递）。被引用的别名可能在本模块（HomeSummary→
  // AdminHomeStats）也可能跨模块，跨模块者进 typesReferenced 补 import type；展开须先于
  // import 行的拼装
  const looseSchemas = new Map()
  for (const name of schemaNames) {
    const loose = PRESENCE_LOOSE[name]
    if (!loose) continue
    const looseProps = Object.entries(schemas[name].properties ?? {}).filter(([key]) =>
      loose.includes(key),
    )
    looseSchemas.set(name, { properties: Object.fromEntries(looseProps) })
    for (const [, sub] of looseProps) collectTypeRefs(sub, new Set())
  }

  const imports = new Map()
  for (const [, target] of referenced) imports.set(target, new Set())
  for (const [name, target] of referenced) imports.get(target).add(isFnName(name))

  const out = [
    GENERATED_HEADER(
      `运行时响应守卫（${isCommon ? '跨域共享' : `${mod} 域`}）：嵌套 \`v is T\` 谓词，纯直线代码、无 zod；`,
    ),
    `// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。`,
  ]
  // import 顺序按本仓排序守卫就地写对（父级先于同级、组内码点序），产物不靠 --fix 修补
  out.push(`import type { components } from '../schema'`)
  out.push(
    `import type { Narrowed${schemaNames.some((name) => PRESENCE_LOOSE[name]) ? ', Loose' : ''} } from './_narrow'`,
  )
  const guardImports = [...imports.entries()].filter(([, fns]) => fns.size)
  for (const [target, fns] of guardImports.sort(([a], [b]) => byCodePoint(a, b)))
    out.push(`import { ${[...fns].sort().join(', ')} } from './${target}.guards'`)
  for (const [target, names] of [...typesReferenced].sort(([a], [b]) => byCodePoint(a, b)))
    out.push(`import type { ${[...names].sort().join(', ')} } from './${target}.guards'`)
  out.push('', `type Schemas = components['schemas']`, '')
  for (const name of schemaNames) {
    const loose = PRESENCE_LOOSE[name]
    if (loose) {
      out.push(
        `/** ${name}（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影 + ${loose.join('/')} 在场宽容（见生成器 PRESENCE_LOOSE 白名单） */`,
      )
      out.push(
        `export type ${name} = Loose<Narrowed<Schemas['${name}']>, ${inlinePredicateType(looseSchemas.get(name))}>`,
      )
    } else if (isEmptySchema(schemas[name])) {
      // 空模式（JsonElement 透传/匿名载荷）：unknown 直出，不经 Narrowed——
      // Narrowed 的条件类型对 unknown 的 null 档判定恒真，递归展开直接爆深（TS2589 实证）
      out.push(`/** ${name}（XsBigData.Api.json components.schemas）的视图类型：任意 JSON 透传 */`)
      out.push(`export type ${name} = unknown`)
    } else {
      out.push(
        `/** ${name}（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */`,
      )
      out.push(`export type ${name} = Narrowed<Schemas['${name}']>`)
    }
    out.push('')
  }
  for (const body of bodies) {
    out.push(body)
    out.push('')
  }
  if (myEntries.length) {
    out.push('// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----')
    out.push(
      '// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行',
    )
    out.push('')
    for (const e of myEntries.sort((a, b) => byCodePoint(a.path, b.path))) {
      const inner = emitCheck(entryEffectiveData(e), 'v', 0)
      const pred = entryPredicateType(e)
      out.push(
        `/** GET ${e.path} 的 data 载荷守卫${e.nullable ? '（未配置时服务端合法回 null）' : ''} */`,
      )
      out.push(`export function ${e.name}(v: unknown): v is ${pred} {`)
      out.push(`  return ${inner}`)
      out.push('}')
      out.push('')
    }
  }
  return out.join('\n')
}

/** 把 data 模式里的纯 null 档剥掉（null 语义由入口守卫的 nullable 白名单单独表达，
 * 不跟随信封导出器的通用 oneOf[null,T] 形状） */
function stripNullMember(d) {
  const isNullMember = (m) =>
    m.type === 'null' || (Array.isArray(m.type) && m.type.length === 1 && m.type[0] === 'null')
  if (d.oneOf) {
    const rest = d.oneOf.filter((m) => !isNullMember(m))
    return rest.length === 1 ? rest[0] : { ...d, oneOf: rest }
  }
  if (Array.isArray(d.type) && d.type.includes('null'))
    return { ...d, type: d.type.filter((t) => t !== 'null') }
  return d
}

/** 入口守卫的生效 data 模式：缺省剥 null（success=true 却无载荷 = 漂移，与手写 zod 时代口径一致）；
 * 语义性可空端点（白名单）保留 null 档 */
function entryEffectiveData(entry) {
  return entry.nullable ? entry.data : stripNullMember(entry.data)
}

/** 入口守卫的谓词类型：data 为 $ref 时即该 schema 的视图类型；可空端点补 `| null`；
 * 内联形状（数组等）直接用结构化类型字面量 */
function entryPredicateType(entry) {
  const base = inlinePredicateType(stripNullMember(entry.data))
  return entry.nullable ? `${base} | null` : base
}

function inlinePredicateType(schema) {
  const name = refName(schema)
  if (name) return `${name}` // 引用档的可空性由被引类型自己表达
  if (schema.enum) {
    const parts = schema.enum.map((m) => JSON.stringify(m))
    if (schema.nullable) parts.push('null')
    return parts.length === 1 ? parts[0] : parts.join(' | ')
  }
  if (schema.oneOf || schema.anyOf) {
    const parts = (schema.oneOf ?? schema.anyOf).map(inlinePredicateType)
    if (schema.nullable && !parts.includes('null')) parts.push('null')
    return parts.length === 1 ? parts[0] : `(${parts.join(' | ')})`
  }
  if (Array.isArray(schema.type) || typeof schema.type === 'string') {
    const allTypes = Array.isArray(schema.type) ? [...schema.type] : [schema.type]
    if (allTypes.includes('null') || schema.nullable === true) {
      const rest = allTypes.filter((t) => t !== 'null')
      if (!rest.length) return 'null'
      const inner = inlinePredicateType({ ...schema, type: rest, nullable: false })
      return `null | ${inner}`
    }
    const types = collapseNumericUnion(allTypes, schema)
    if (types.length === 1) {
      const t = types[0]
      if (t === 'array') return `${inlinePredicateType(schema.items ?? {})}[]`
      if (t === 'string') return 'string'
      if (t === 'boolean') return 'boolean'
      if (t === 'number' || t === 'integer') return 'number'
    }
  }
  if (schema.additionalProperties)
    return `{ [key: string]: ${inlinePredicateType(schema.additionalProperties)} }`
  if (schema.properties) {
    // 内联对象（在场宽容视图的 O 分支展开）：逐键结构化渲染，键恒必填——可缺省由 Loose 的映射统一加
    const parts = Object.entries(schema.properties).map(([k, sub]) => {
      if (!/^[A-Za-z_$][\w$]*$/.test(k)) fail(`内联对象属性名 ${k} 不是合法标识符，须扩展取值形态`)
      return `readonly ${k}: ${inlinePredicateType(sub)}`
    })
    return `{ ${parts.join('; ')} }`
  }
  if (!schema.type && !schema.properties) return 'unknown'
  fail(`入口谓词类型遇到未支持的形状：${JSON.stringify(schema).slice(0, 120)}`)
}

// ---------------------------------------------------------------------------
// 类型层 emitter（schema.d.ts）
// ---------------------------------------------------------------------------

/** 产物按 4 空格步进缩进；pad(depth) 即该行的行首空白 */
const pad = (depth) => ' '.repeat(depth * 4)

/** 描述里的换行按此续行，且续行内容原样保留（后端 XML 文档的续行自带缩进，压平会丢排版） */
const JSDOC_LB = /\r?\n/g

/** 注记行的取值：title/summary → Format → @deprecated → @description/@default/@example → @constant → @enum。
 * 顺序与 openapi-typescript 的 addJSDocComment 一致——这份产物的形状就是全仓类型层的依据，
 * 换实现不换形状，改后端注释时才不会只看到"描述换了行"的 diff */
function jsdocItems(node) {
  const items = []
  if (node.title) items.push(String(node.title).trim().replaceAll(JSDOC_LB, '\n *     '))
  if (node.summary) items.push(String(node.summary).trim().replaceAll(JSDOC_LB, '\n *     '))
  if (node.format) items.push(`Format: ${node.format}`)
  if (node.deprecated) items.push('@deprecated')
  for (const field of ['description', 'default', 'example']) {
    const value = node[field]
    // 空串只丢 description：default: "" 的空值本身是契约信息（不给值也是空串），CLI 同式留档
    if (value === undefined || (value === '' && field === 'description')) continue
    const text = typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value)
    items.push(`@${field} ${text.trim().replaceAll(JSDOC_LB, '\n *     ')}`)
  }
  if ('const' in node) items.push('@constant')
  if (node.enum) {
    const type = Array.isArray(node.type)
      ? node.type.join('|')
      : typeof node.type === 'string'
        ? node.type
        : 'unknown'
    items.push(`@enum {${type}${node.nullable ? '|null' : ''}}`)
  }
  return items
}

/** 注记块：只有一条且不含换行 → 一行式；否则多行块。描述里出现注释收尾符时转义成 `*\/`，
 * 否则产物里那段 JSDoc 会提前闭合 */
function emitJsdoc(node, depth) {
  const items = jsdocItems(node).map((i) => i.replaceAll('*/', '*\\/'))
  if (!items.length) return []
  if (items.length === 1 && !items[0].includes('\n')) return [`${pad(depth)}/** ${items[0]} */`]
  const rows = []
  for (const item of items)
    for (const line of item.split('\n'))
      rows.push(line.startsWith(' *') ? `${pad(depth)}${line}` : `${pad(depth)} * ${line}`)
  return [`${pad(depth)}/**`, ...rows, `${pad(depth)} */`]
}

/** 属性名：合法标识符直写，否则带引号（后端 record 逐键构造时偶有连字符键） */
const propKey = (key) => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key))

/** 未列进 required 的属性打 `?`；带 default 的属性例外（不给值也非空，语义上必填）。
 * 与 openapi-typescript 的 optional 判定同式——components.schemas 段不在 parameters/requestBody
 * 路径下，故该例外在此恒成立 */
function isOptional(owner, key, node) {
  if (owner.required?.includes(key)) return false
  return !('default' in node && node.default !== undefined)
}

/** 数组成员的括号判据：联合档（`|`）与交叉档（`&`）和数组档自身必须括起来，
 * 原子/引用/Record/内联对象直写——`readonly readonly string[][]` 不是合法 TS，
 * 而 `readonly {...}[]` 是。判据读渲染后的文本并按括号计深，
 * 免得与 emitType 的分档逻辑两处各写一遍而漂移（内联对象体里的 `|` 属深度 >0，不算顶层联合） */
function hasTopLevelOperator(text, ops) {
  let depth = 0
  for (const ch of text) {
    if (ch === '{' || ch === '(' || ch === '[' || ch === '<') depth++
    else if (ch === '}' || ch === ')' || ch === '>' || ch === ']') depth--
    else if (depth === 0 && ops.includes(ch)) return true
  }
  return false
}
const needsArrayParens = (item) => item.startsWith('readonly ') || hasTopLevelOperator(item, '|&')
const asArrayType = (item) =>
  needsArrayParens(item) ? `readonly (${item})[]` : `readonly ${item}[]`
/** 联合成员位：成员自身是联合/交叉档时括起来（`("a" | "b") | number`、`({…} & {…}) | string`），
 * 数组档与原子/对象档不括——TS 打印器只对同级运算符下手 */
const asUnionMember = (text) => (hasTopLevelOperator(text, '|&') ? `(${text})` : text)

/** 内联对象（record 或匿名 properties）：成员一律 readonly，收尾花括号回到起手的缩进层 */
function emitInlineObject(node, depth) {
  const props = []
  for (const [key, sub] of Object.entries(node.properties ?? {})) {
    props.push(...emitJsdoc(sub, depth + 1))
    props.push(
      `${pad(depth + 1)}readonly ${propKey(key)}${isOptional(node, key, sub) ? '?' : ''}: ${emitType(sub, depth + 1)};`,
    )
  }
  // 索引签名三档与 CLI 同式：additionalProperties 是带键的对象 → 取该类型；
  // true 或 {} → 值域无约束（unknown）；缺省/false → 不发索引签名。
  // 索引签名行不带注记：CLI 构造的是 createIndexSignature，additionalProperties 上的
  // description/format 一类注记根本没人接手，跟着发就多出这份产物没有的行
  const ap = node.additionalProperties
  const explicit = !!ap && typeof ap === 'object' && Object.keys(ap).length > 0
  const implicit = ap === true || (!!ap && typeof ap === 'object' && !Object.keys(ap).length)
  const index = []
  if (explicit) index.push(`${pad(depth + 1)}readonly [key: string]: ${emitType(ap, depth + 1)};`)
  else if (implicit) index.push(`${pad(depth + 1)}readonly [key: string]: unknown;`)
  const block = (rows) => `{\n${rows.join('\n')}\n${pad(depth)}}`
  // 属性与索引签名同时在场时，CLI 发的是交叉类型，而不是把索引签名塞进同一个对象块
  if (props.length && index.length) return `${block(props)} & ${block(index)}`
  const rows = props.length ? props : index
  if (!rows.length) return 'Record<string, never>'
  return block(rows)
}

/** OpenAPI 3.0 的 nullable 档 = 值域再多一个 null（null 已在档内时调用方不走这里，不重复拼）；
 * 基座本身是联合档时先括起来再拼末档（`(string | number) | null`，与 CLI 同式） */
const nullableTail = (node, base, isUnion) =>
  node.nullable !== true ? base : `${isUnion ? `(${base})` : base} | null`

/** JSON Schema 节点 → TS 类型文本。depth 是该节点落笔行的缩进层，
 * 内联对象的成员取 depth+1（数组/引用的成员不换行，故 depth 直通） */
function emitType(node, depth) {
  if (!node || typeof node !== 'object') return 'unknown' // additionalProperties: true / 布尔档
  const name = refName(node)
  // 具名引用档的 nullable 不参与渲染：引用指向的类型已自带可空性，CLI 同档忽略
  if (name) return `components["schemas"]["${name}"]`
  if (node.allOf) fail('类型层未覆盖 allOf——先核对后端契约文档里出现了什么新形态')
  // const 单值档先于 enum/type 判：它是"值域恰为这一个字面量"，直出字面量而非其声明类型。
  // 只认标量档：数组/对象 const 在 CLI 里经 TS 打印器铺成逐行元组，本仓后端（STJ）从不产出，
  // 真出现了先核对来源，不为一个不存在的形状复刻打印器排版。const 的 nullable 无值域增量，同样不参与渲染
  if ('const' in node && node.const !== null && node.const !== undefined) {
    if (typeof node.const === 'object')
      fail(
        `类型层遇到非标量 const（${JSON.stringify(node.const).slice(0, 60)}）——先核对文档来源再定渲染`,
      )
    return JSON.stringify(node.const)
  }
  const union = node.oneOf ?? node.anyOf
  if (union) {
    const parts = union.map((m) => asUnionMember(emitType(m, depth)))
    const base = parts.length === 1 ? parts[0] : parts.join(' | ')
    if (parts.includes('null')) return base
    return nullableTail(node, base, parts.length > 1)
  }
  if (node.enum) {
    const parts = node.enum.map((m) => JSON.stringify(m))
    // nullable（3.0 档）与 type 联合里的 null 都表达"值域含 null"，一律拼成末档
    if (node.nullable || (Array.isArray(node.type) && node.type.includes('null')))
      parts.push('null')
    return parts.join(' | ')
  }
  const types = Array.isArray(node.type) ? [...node.type] : node.type ? [node.type] : []
  if (!types.length)
    return node.properties || node.additionalProperties
      ? nullableTail(node, emitInlineObject(node, depth), false)
      : 'unknown' // 未声明类型档 = 值域无约束，null 本来就在值域里
  const parts = types.map((t) => emitAtomicType(t, node, depth))
  const base = parts.length === 1 ? parts[0] : parts.join(' | ')
  if (types.includes('null')) return base
  return nullableTail(node, base, parts.length > 1)
}

function emitAtomicType(type, node, depth) {
  switch (type) {
    case 'null':
      return 'null'
    case 'string':
      return 'string'
    case 'boolean':
      return 'boolean'
    case 'number':
    case 'integer':
      // STJ 对 int32/int64/double/decimal 恒导 ["integer"|"number","string"] 保守联合，联合档序
      // 跟随文档；运行期真实形状只有 number，收窄见 guards/_narrow.ts 的 NormNum
      return 'number'
    case 'array':
      return asArrayType(emitType(node.items ?? {}, depth))
    case 'object':
      return emitInlineObject(node, depth)
    default:
      fail(`类型层遇到未覆盖的 schema 类型档：${type}`)
  }
}

/** schema.d.ts 的类型层：只出 components["schemas"] 这一段——全仓消费点（guards 的
 * `import type { components }`）要的就是它；paths 树是文档结构的逐层复刻，零消费却要随
 * 每次端点改动刷出上千行排版 diff，故不再产出 */
function buildSchemaTypesModule(schemas) {
  const out = ['export interface components {', '    schemas: {']
  for (const [name, s] of Object.entries(schemas)) {
    if (s.readOnly || s.writeOnly)
      fail(`schema ${name} 带 readOnly/writeOnly——类型层未覆盖该档位，先核对渲染语义`)
    out.push(...emitJsdoc(s, 2))
    out.push(`        readonly ${propKey(name)}: ${emitType(s, 2)};`)
  }
  out.push('    };', '}')
  return `${out.join('\n')}\n`
}

// ---------------------------------------------------------------------------
// 产物落盘（两遍 diff 为零的防呆自检 + 仅写有变化者 + 残留清理）
// ---------------------------------------------------------------------------

const DTS_HEADER = [
  '// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。',
  '// 类型层：本脚本的 emitter 遍历 components.schemas（属性与数组一律 readonly）；运行时守卫见 ./guards/。',
  '//',
].join('\n')

/** 派生索引 → 全部入库产物；键为 src/api/contracts 下的相对路径（落盘时再拼绝对路径，
 * 让这层完全不依赖 fs 与 process，可被测试直接驱动逐字节比对） */
export function emitAll(analysis) {
  const files = new Map()
  files.set(
    'schema.d.ts',
    `${DTS_HEADER}\n${buildSchemaTypesModule(analysis.schemas)}`.replaceAll('\r\n', '\n'),
  )
  files.set('guards/_narrow.ts', NARROW_TS)
  const enums = buildEnumsModule(analysis.schemas)
  if (enums !== null) files.set('enums.ts', enums)
  for (const mod of DOMAIN_MODULES)
    files.set(`guards/${mod}.guards.ts`, buildGuardModule(mod, analysis))
  return files
}

async function main() {
  const checkOnly = process.argv.includes('--check')
  if (checkOnly && !existsSync(DOC_PATH))
    fail(
      `契约文档不存在（${DOC_PATH}）——先跑 XS_CONTRACT_GEN=1 dotnet build -p:OpenApiGenerateDocuments=true`,
    )
  const doc = JSON.parse(await readFile(DOC_PATH, 'utf8'))
  const analysis = analyze(doc)
  const files = emitAll(analysis)
  // 防呆：连解析一起再跑一遍，产物逐字节一致才落盘——纯函数化之后这一遍覆盖到 analyze，
  // 任何非确定因素（隐藏的 Date/random、遍历序漂移、解析期改写文档）都会当场红掉，
  // 而不是留下一次能跑、下次跑结果不同的"薛定谔产物"
  const repeat = emitAll(analyze(doc))
  for (const [rel, content] of files)
    if (repeat.get(rel) !== content) fail(`两遍生成结果不一致（非确定产物）：${rel}`)
  if (files.size !== repeat.size) fail('两遍生成的文件集合不一致')

  await mkdir(GUARDS_DIR, { recursive: true })

  let created = 0
  let updated = 0
  let unchanged = 0
  for (const [rel, content] of files) {
    const path = join(CONTRACTS_DIR, rel)
    const prev = existsSync(path) ? await readFile(path, 'utf8') : null
    if (prev === content) {
      unchanged++
      continue
    }
    await writeFile(path, content)
    prev === null ? created++ : updated++
  }

  // 残留清理：guards/ 下不再被本脚本承认的文件就地删除（域改名/拆分后的孤儿不留成僵尸 chunk）
  const expected = new Set([...files.keys()].filter((rel) => rel.startsWith('guards/')))
  for (const f of await readdir(GUARDS_DIR)) {
    if (!expected.has(`guards/${f}`) && (f.endsWith('.ts') || f.endsWith('.d.ts'))) {
      await rm(join(GUARDS_DIR, f))
      console.log(`  已清理残留：${f}`)
    }
  }

  if (checkOnly) {
    if (created || updated)
      fail(
        `契约产物与文档不同步（新建 ${created}、更新 ${updated}）——本地跑一次 npm run contracts 刷新后随改动一起提交`,
      )
    console.log(
      `✓ 契约产物新鲜：读路径守卫覆盖 ${analysis.guardSchemas.size} 个 schema / ` +
        `${analysis.entryGuards.length} 个 GET 端点，全部文件与文档一致`,
    )
    return
  }
  console.log(
    `✓ 契约产物已刷新：读路径守卫覆盖 ${analysis.guardSchemas.size} 个 schema / ` +
      `${analysis.entryGuards.length} 个 GET 端点；新建 ${created}、更新 ${updated}、未变 ${unchanged}`,
  )
}

if (import.meta.main)
  await main().catch((err) => {
    // ::error:: 是 Actions 的注解语法，CI 里直接落在 PR 的 Files changed 上；
    // 非生成器异常（读不到文档等）照原样抛栈，别把真故障洗成一行中文提示
    console.error(err instanceof ContractGenError ? `::error::${err.message}` : err)
    process.exitCode = 1
  })
