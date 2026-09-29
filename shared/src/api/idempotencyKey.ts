/**
 * 幂等键生成(R6):创建类 POST 的「提交意图」标识。
 *
 * 弱网下「请求已发出、响应没回来」的用户重进重提,客户端在途锁防不住——
 * 服务端按(用户, 路由, 键)唯一仲裁,同键回放首次响应。键的生命周期是一次提交会话:
 * 弹窗类由 useGuardedSubmit 持有(失败重试复用、成功后再点才换发),表单关闭/页面离开即弃。
 * UUID 形态天然跨用户/跨端点不撞,服务端只做长度护栏。
 *
 * 为什么不能只写 `crypto.randomUUID()`:它是安全上下文专属 API,而内网部署常按
 * `http://<IP>` 直接发——非 localhost/127.0.0.1 的 http 源不是可信源,浏览器根本不挂
 * 这个方法,点一次提交即当场 TypeError。`getRandomValues` 是 Crypto 接口里唯一在
 * 非安全上下文也可用的成员,故缺 native 时按 RFC 4122 的 v4 位型自拼一枚,
 * 产出形状与 randomUUID 逐字同形。
 */
export function newIdempotencyKey(): string {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : uuidV4FromRandomValues()
}

/** 36 字符(含连字符)小写 v4 UUID,与 `crypto.randomUUID()` 同形:版本 nibble 落 4、变体 nibble 落 8–b */
function uuidV4FromRandomValues(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** 创建类 POST 的幂等键请求头(R6-3):键由调用方的提交会话持有(useGuardedSubmit),可选传递;
 * api 函数显式传参而非统一自动附键——不该去重的请求不认领。 */
export function idempotencyKeyHeaders(
  key?: string,
): { headers: Record<string, string> } | undefined {
  return key ? { headers: { 'Idempotency-Key': key } } : undefined
}
