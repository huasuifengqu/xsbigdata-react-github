import { ApiError } from './http'

/**
 * 响应守卫层的按需装载点(R8-2)——各 api 域函数取生成守卫的唯一入口。
 *
 * 守卫本体是 `npm run contracts` 从后端 OpenAPI 文档生成的嵌套 `v is T` 谓词
 * (shared/src/api/contracts/guards/*.ts,按域分模块、纯直线代码),形状漂移
 * (字段改名/缺失、枚举越档、data:null)在 API 边界被拦成 ApiError,不再流入深层渲染。
 *
 * 为什么按域动态 import:守卫模块若被域 api 模块静态引,就会经 @shared 归入首屏静态依赖。
 * 守卫虽是小体量直线代码,但按需分块让"加守卫"不必重付首屏字节——这是 R1 生成守卫的
 * 性能配套:没有这一步,契约守卫会把生成体积钉进首屏,R1 收益被吃掉。
 *
 * 为什么在模块加载时就预热:动态 import 若等到响应落地才发起,校核点会多等一个串行往返;
 * 本模块随入口即执行,这里的 import() 与首个 API 请求同时发出,守卫 chunk 与业务响应并行落地。
 * 失败不驻留:弱网/换版期间 chunk 拉取可能失败,按域清掉缓存引用让下一次调用重新发起。
 */

/** 守卫 chunk 装载器表:键即域。common.guards 是跨域共享 schema 的落位模块。 */
const loaders = {
  common: () => import('./contracts/guards/common.guards'),
  auth: () => import('./contracts/guards/auth.guards'),
  system: () => import('./contracts/guards/system.guards'),
  archives: () => import('./contracts/guards/archives.guards'),
  devices: () => import('./contracts/guards/devices.guards'),
  census: () => import('./contracts/guards/census.guards'),
  etl: () => import('./contracts/guards/etl.guards'),
  screen: () => import('./contracts/guards/screen.guards'),
  portal: () => import('./contracts/guards/portal.guards'),
  'portal-admin': () => import('./contracts/guards/portal-admin.guards'),
} as const

export type GuardDomain = keyof typeof loaders

export type GuardsOf<K extends GuardDomain> = Awaited<ReturnType<(typeof loaders)[K]>>

/** 每域一条装载 promise 的缓存:成功装载在进程内共享,失败即清槽可重试 */
const pending = new Map<GuardDomain, Promise<unknown>>()

function load<K extends GuardDomain>(domain: K): Promise<GuardsOf<K>> {
  const p = loaders[domain]()
  // 失败时清掉缓存引用让下次调用重发;同时让预热这条无人 await 的 import 失败时不落 unhandledrejection
  p.catch(() => {
    if (pending.get(domain) === p) pending.delete(domain)
  })
  return p as Promise<GuardsOf<K>>
}

/** 取某域守卫模块(已在装载中则复用同一条 promise)。 */
export function guardsOf<K extends GuardDomain>(domain: K): Promise<GuardsOf<K>> {
  const cached = pending.get(domain)
  if (cached) return cached as Promise<GuardsOf<K>>
  const p = load(domain)
  pending.set(domain, p)
  return p
}

/** 未指明端时的兜底预热清单(历史四域口径):仅生成器/测试的兜底;双端入口一律显式传参。 */
const DEFAULT_PRELOAD_DOMAINS: readonly GuardDomain[] = [
  'common',
  'portal',
  'portal-admin',
  'screen',
]

/**
 * 入口装配时预热(分端,L-p1):与首个 API 请求并行,不在响应路径上串行加一跳。
 * 预热域是端各自的常驻面——web 主入口 ['common','portal-admin','screen'](审核/大屏),
 * 门户入口 ['common','portal'];不传参回落历史四域,仅为既有用例的兜底口径,
 * 生产入口显式传参,避免把对端域的守卫 chunk 拉进自家首访字节(web 曾代拉 portal 1.4KB gzip)。
 */
export function preloadGuardChunks(
  domains: readonly GuardDomain[] = DEFAULT_PRELOAD_DOMAINS,
): void {
  for (const domain of domains) void guardsOf(domain)
}

/** 守卫校核失败的标准错误:status=0(请求本身成功,不该重试)。
 * 状态码口径:0 档在双错误口径里已与"网络/超时"同级(不可重试语义由文案承载),
 * 有意不占用 502——502 会被误读为网关/上游宕机,而形状漂移时请求其实成功了;
 * 也不与业务 4xx 混淆(那些是"请求有问题",这是"响应有问题")。
 * context(请求路径 + 期望形状名)刻意进文案:这是形状漂移的排查锚点,
 * 只点名契约形状,不透出载荷内容。 */
export function schemaMismatchError(context: string): ApiError {
  return new ApiError(0, `接口返回数据格式异常(${context})`)
}

/**
 * 响应守卫接线(R8-2 落地):各域 api 的 GET 读路径把请求 promise 与本域守卫的
 * "取谓词"一并交给它,载荷过守卫核形状后**原样返回**(不复制不改写),函数对外
 * 签名与返回类型不变;核不过当场抛 schemaMismatchError,上下文带请求路径与期望
 * 形状名,形状漂移(字段改名/缺失、枚举越档、data:null)在 API 边界即可定位。
 *
 * - `path`/`shape` 只进错误文案:请求端点与期望形状名(生成守卫的谓词类型名),
 *   与 pick 的谓词引用互为对账——守卫再生成改名时 pick 处编译期即红。
 * - 校核失败:见 schemaMismatchError 的状态码口径注释。
 * - 守卫 chunk 装载失败(弱网/换版):**降级放行**——守卫的职责是形状漂移探测,
 *   不能因 chunk 拉取失败把成功的业务响应打成错误;装载器"失败不驻留"让下一次
 *   调用重新发起装载,降级自愈,无需调用方补偿。谓词取值异常(理论不可达,pick
 *   处有编译期对账)同样落入降级分支,宁可放过不可误杀。
 * - 请求本身失败(网络/业务错误)原样穿透,守卫不掺和错误路径。
 */
export async function withGuard<T, K extends GuardDomain>(
  request: Promise<T>,
  domain: K,
  path: string,
  shape: string,
  pick: (guards: GuardsOf<K>) => (v: unknown) => boolean,
): Promise<T> {
  const [payload, check] = await Promise.all([
    request,
    guardsOf(domain)
      .then(pick)
      .catch(() => null),
  ])
  if (check && !check(payload)) throw schemaMismatchError(`${path} 期望 ${shape}`)
  return payload
}
