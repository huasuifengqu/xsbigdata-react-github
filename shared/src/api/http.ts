/**
 * xsbigdata 后端统一 HTTP 基座(P6 换原生 fetch,nkyoa 同款管线):
 * - 解析 JSON 后识别 `{ success, data, message }` 信封。非信封 JSON 原样返回，
 *   信封的 success 或 message 形状异常时抛错，合法成功信封解包 data。文件流由调用方另行读取。
 * - 双错误口径:全局异常兜底的 ProblemDetails(title)与业务 ApiResponse(message);
 * - CSRF 双提交维持本仓形态:读 JS 可读的 XSRF-REQUEST cookie → 写 X-XSRF-TOKEN 头
 *   (fetch 直控头,axios 适配器在拦截器后运行的时序坑不复存在);
 * - 401 交由各端注入的 onSessionExpired 处理(管理端/门户登录路径不同);
 * - 超时 30s 兜底,FormData(附件上传)自动落 300s 上传档;AbortSignal 透传承接 react-query 竞态取消。
 */

/** 后端统一 JSON 响应信封。code 是可选业务错误码，前端按码分支。 */
export interface ApiEnvelope<T> {
  success: boolean
  data: T | null
  message: string | null
  code?: string | null
}

/** 信封机器码登记(消费面按码分支,与信封 code 字段配套):本仓现存的码随使用面落地。
 * TwoFactorTicketInvalid——登录二步验证票据已死(过期/失败作废/账号态已变),登录页据此回密码步;
 * TwoFactorSetupSessionInvalid——绑定会话已死(5 分钟 TTL/一次性),TwoFactorDialog 据此原位重铸 setupTicket。 */
export const ApiErrorCode = {
  TwoFactorTicketInvalid: 'TwoFactorTicketInvalid',
  TwoFactorSetupSessionInvalid: 'TwoFactorSetupSessionInvalid',
} as const

/** 业务错误:200+success=false(业务拒绝)与 4xx/5xx 同构呈现。
 * code 随信封透传，缺失时为 null。message 用于向用户展示。 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string | null

  constructor(status: number, message: string, code: string | null = null) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** 读取写请求要回传的 antiforgery request token(与后端双提交校验配套)。 */
export function xsrfRequestToken(): string | null {
  return document.cookie.match(/(?:^|;\s*)XSRF-REQUEST=([^;]+)/)?.[1] ?? null
}

/**
 * 引导/重签防伪令牌对。生产同源托管下页面 HTML 导航会触发后端签发;前后端分离调试
 * (Vite 端口)时由前端显式调用本接口签发。令牌 purpose 绑定用户名,登录成功/换号后
 * 必须重签一次。此处不检查响应状态，网络异常也交由后续写请求的防伪校验体现。
 * 门户端签发端点不同(/api/portal/auth/state),经 path 参数覆盖。
 */
export async function ensureCsrfToken(path = '/api/auth/csrf'): Promise<void> {
  try {
    await fetch(path, { credentials: 'same-origin' })
  } catch {
    /* 忽略:见上方说明 */
  }
}

/** 把 react-query 提供的 AbortSignal 合并进请求配置(exactOptionalPropertyTypes 下不能显式传 undefined)。 */
export function withSignal(signal: AbortSignal | undefined): { signal?: AbortSignal } {
  return signal ? { signal } : {}
}

/** 默认请求超时:请求挂死时 useQuery 恒 isPending,用户除了刷新没有任何出路。 */
export const DEFAULT_TIMEOUT_MS = 30_000

/** FormData 请求默认使用 300 秒超时，为慢链路上传留出时间。响应体读取也受同一中止信号约束。 */
const UPLOAD_TIMEOUT_MS = 300_000

/** 请求配置(与既有调用方写法同形):signal 合并取消、timeout 覆盖默认档。
 * headers 供创建类 POST 的 Idempotency-Key(R6)等显式附加。 */
interface HttpConfig {
  signal?: AbortSignal | undefined
  timeout?: number | undefined
  headers?: Record<string, string> | undefined
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

/** 信封形状的运行时校核(`ApiEnvelope<T>` 的类型参数只是编译期标记,此处才是真校验):
 * 只核与后端契约同名的稳定字段,`data` 的负载形状由调用方自己的契约负责,不在传输层越权推断。
 * not-envelope 表示对象没有 success 字段或输入并非对象。malformed 表示 success 不是布尔值，
 * 或非空 message 不是字符串。此处不校验 data 字段。 */
type EnvelopeCheck =
  | { kind: 'not-envelope' }
  | { kind: 'malformed' }
  | { kind: 'ok'; envelope: ApiEnvelope<unknown> }

/** 信封允许 message 缺省或为 null，存在且非空时须为字符串。 */
const isOptionalStringOrNull = (v: unknown): boolean =>
  v === undefined || v === null || typeof v === 'string'

function checkEnvelope(value: unknown): EnvelopeCheck {
  if (typeof value !== 'object' || value === null) return { kind: 'not-envelope' }
  const obj = value as Record<string, unknown>
  if (!('success' in obj)) return { kind: 'not-envelope' }
  if (typeof obj.success !== 'boolean' || !isOptionalStringOrNull(obj.message))
    return { kind: 'malformed' }
  return { kind: 'ok', envelope: obj as unknown as ApiEnvelope<unknown> }
}

function buildHeaders(
  method: HttpMethod,
  payload: unknown,
  extra?: Record<string, string>,
): Headers {
  const headers = new Headers()
  // CSRF 双提交(本仓形态):XSRF-REQUEST cookie(request 形态令牌)→ X-XSRF-TOKEN 头。
  // 只对不安全方法附带(axios 的同款口径);cookie 值保持原样回传,解码是服务端的事
  if (method !== 'GET') {
    const token = xsrfRequestToken()
    if (token) headers.set('X-XSRF-TOKEN', token)
  }
  // JSON 体声明类型;FormData 不设 Content-Type——multipart boundary 由浏览器生成,
  // 写死类型会丢 boundary,后端 [FromForm] 绑定随之失败
  if (payload !== undefined && payload !== null && !(payload instanceof FormData))
    headers.set('Content-Type', 'application/json')
  for (const [name, value] of Object.entries(extra ?? {})) headers.set(name, value)
  return headers
}

/** 网络层失败归一:fetch 以 reject(TypeError) 报连接失败;AbortSignal 合并的信号中止时
 * 以中止方的 reason reject——TimeoutError 是本层超时(与 axios 的 ECONNABORTED 同档),
 * 调用方取消也可能拒绝 fetch。只有 TimeoutError 使用超时文案，其余 fetch 拒绝统一用网络异常文案。 */
function normalizeTransportError(e: unknown): ApiError {
  if (e instanceof DOMException && e.name === 'TimeoutError')
    return new ApiError(0, '请求超时,请稍后重试')
  return new ApiError(0, '网络异常,请检查网络连接后重试')
}

/** 传输管线:发出请求并解读响应,resolve 一律带负载、失败一律抛 ApiError。
 * 超时从发请求起整体计时(比只护到响应头的口径严);调用方 signal 与超时信号
 * 经 AbortSignal.any 合并,任一先中止即掐断请求 */
async function transport(
  url: string,
  method: HttpMethod,
  payload: unknown,
  options: {
    timeoutMs: number
    signal?: AbortSignal | undefined
    headers?: Record<string, string> | undefined
    onSessionExpired: () => void
  },
): Promise<unknown> {
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs)
  const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal
  const init: RequestInit = {
    method,
    signal,
    // Cookie 随同源请求携带(会话凭据只在 Cookie 里)
    credentials: 'same-origin',
    headers: buildHeaders(method, payload, options.headers),
  }
  const body =
    payload === undefined || payload === null
      ? undefined
      : payload instanceof FormData
        ? payload
        : JSON.stringify(payload)
  if (body !== undefined) init.body = body

  let res: Response
  try {
    res = await fetch(url, init)
  } catch (e) {
    throw normalizeTransportError(e)
  }

  // 无 JSON、解析失败或响应体读取被中止都会令 raw 为 undefined，仍按 HTTP 状态分流。
  const raw: unknown = await res.json().catch(() => undefined)

  if (res.ok) {
    const checked = checkEnvelope(raw)
    // 非信封响应返回 JSON 解码结果，信封成功则解包 data。
    if (checked.kind === 'not-envelope') return raw
    // 带 success 字段却不是合法信封:宁可当场拒绝,也不能把来历不明的载荷当成 T 交给业务层
    if (checked.kind === 'malformed') throw new ApiError(res.status, '服务响应格式异常,请稍后重试')
    if (checked.envelope.success) return checked.envelope.data
    // 机器码随信封透传:code 不进信封校核面(可空字段不触发 malformed),透传时守形状——
    // 非 string 一律归 null(反代/异常体把字段塞成别的类型的防御)
    const code = typeof checked.envelope.code === 'string' ? checked.envelope.code : null
    throw new ApiError(res.status, checked.envelope.message ?? '操作失败', code)
  }

  // ---- 错误响应(res.ok 为 false)----
  const errBody = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  // 双口径:全局异常兜底是 ProblemDetails(title),业务主动失败是 ApiResponse(message);
  // 机器码与业务失败同构呈现——失败信封若带 code 同样透传(ProblemDetails 无此字段即 null)
  const server: string | undefined =
    typeof errBody.title === 'string' && errBody.title
      ? errBody.title
      : typeof errBody.message === 'string' && errBody.message
        ? errBody.message
        : undefined
  const serverCode: string | null = typeof errBody.code === 'string' ? errBody.code : null
  const status = res.status
  // R7-2 轻量 403 分支:403 是"这类资源你能不能碰"的权限判定,不再是泛化状态码文案——
  // GET 403 由页面错误态就地呈现,写 403 由调用方 toast,表单输入不丢
  // 无服务端文案时的状态码分档口径:5xx 是服务端故障,一律"服务暂时不可用"不透状态码;
  // 404 内容不存在;429 限流提示稍后再试;403 权限口径(中性措辞,双端通用);
  // 其余 4xx(409 冲突等)语义因端点而异,保留"请求失败(状态码)"原文供排查
  const message: string =
    server ??
    (status === 403
      ? '无权限访问该内容,如有疑问请联系管理员'
      : status === 0
        ? '网络异常,请检查网络连接后重试'
        : status >= 500
          ? '服务暂时不可用,请稍后重试'
          : status === 404
            ? '请求的内容不存在'
            : status === 429
              ? '请求过于频繁,请稍后重试'
              : `请求失败(${status})`)
  if (status === 401) options.onSessionExpired()
  throw new ApiError(status, message, serverCode)
}

/** 与既有调用方同形的请求门面(get/post/put/delete + config.signal/timeout/headers)。
 * 泛型:第二泛型 R 是调用方要的负载类型;首泛型 T 是历史形状的兼容位——旧调用点写
 * `<never, T>` 照常编译(axios 时代同款约定),新代码一律单泛型 `<T>` */
export function createXsHttp(options: { onSessionExpired: () => void }) {
  const request = <R>(
    url: string,
    method: HttpMethod,
    payload: unknown,
    config?: HttpConfig,
  ): Promise<R> => {
    const timeoutMs =
      config?.timeout ?? (payload instanceof FormData ? UPLOAD_TIMEOUT_MS : DEFAULT_TIMEOUT_MS)
    return transport(url, method, payload, {
      timeoutMs,
      signal: config?.signal,
      headers: config?.headers,
      onSessionExpired: options.onSessionExpired,
    }) as Promise<R>
  }
  return {
    get: <T = unknown, R = T>(url: string, config?: HttpConfig): Promise<R> =>
      request<R>(url, 'GET', undefined, config),
    post: <T = unknown, R = T>(url: string, payload?: unknown, config?: HttpConfig): Promise<R> =>
      request<R>(url, 'POST', payload, config),
    put: <T = unknown, R = T>(url: string, payload?: unknown, config?: HttpConfig): Promise<R> =>
      request<R>(url, 'PUT', payload, config),
    delete: <T = unknown, R = T>(url: string, config?: HttpConfig): Promise<R> =>
      request<R>(url, 'DELETE', undefined, config),
  }
}

/** mutation onError 的统一文案提取:ApiError.message 即服务端中文文案或传输层给出的中文兜底;
 * 非 ApiError(编程错误类 JS 异常)不透传技术细节,统一给兜底文案 */
export function apiErrorMessage(e: unknown, fallback = '操作失败,请重试'): string {
  return e instanceof ApiError && e.message ? e.message : fallback
}
