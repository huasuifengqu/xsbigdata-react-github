import * as signalR from '@microsoft/signalr'
import { redirectToLogin as redirectToLoginShared } from '@shared/effects/sessionRedirect'
import { guardsOf, type GuardsOf } from '@shared/api/schemas-loader'
import type { AlertEventRow } from './devices'

/**
 * 告警推送连接(模块级单例):
 * - /alert-hub,断线自动重连(指数退避封顶 60s,无限次——有限次放弃会让长断网后的
 *   推送静默失效直到整页刷新;仅 401 会话吊销交还 onclose 走跳登录),cookie 随同源请求携带;
 * - 服务端事件:ALERT(新告警,{event, source})/ ALERT_READ(未读数变更,-1 = 重连后重拉基线);
 * - 推送载荷在回调入口做运行时窄化(hub 消息是 OpenAPI 契约外的唯一外部数据入口,
 *   .on 泛型标注只是断言):event 复用 devices 域生成行守卫,source/count 手写核查,
 *   核不过整条丢弃并计入 droppedPushCount(静默,理由见该计数器注释);
 * - 客户端按当前基地过滤(baseId=0 为全域告警不丢),基地获取器由布局层注入避免模块环;
 * - onclose 含 Unauthorized → 整页跳登录;登出时 stopAlertHub() 显式关闭。
 */

export interface AlertPushPayload {
  event: AlertEventRow
  source: 'auto' | 'manual'
}

/** devices 域生成行守卫(isAlertEventRow)的函数类型,经 GuardsOf 索引与生成产物对账。 */
type EventRowGuard = GuardsOf<'devices'>['isAlertEventRow']

/**
 * 生成行守卫的运行时引用:startAlertHub 每次建连时经 guardsOf('devices') 装载
 * (生成守卫唯一入口,按需 chunk 不进首屏静态依赖——与 withGuard 同款装载纪律);
 * 装载失败不驻留(guardsOf 内部清槽),下次建连自动重试。
 */
let eventRowGuard: EventRowGuard | null = null

/**
 * 推送载荷校核失败的丢弃计数(按事件名分键):形状漂移的观测位,供测试断言与
 * 将来上报共用。刻意不输出 console——形状漂移属契约级异常,开发期由单测与该计数
 * 暴露,生产期静默丢弃与全仓 console 纪律(仅 ErrorBoundary 一处豁免)一致。
 */
export const droppedPushCount: Record<'ALERT' | 'ALERT_READ', number> = {
  ALERT: 0,
  ALERT_READ: 0,
}

/**
 * ALERT 信封谓词({event, source}):hub 消息不经 OpenAPI 契约生成,.on 泛型标注
 * 只是编译期断言,这里按生成守卫同款防御风格(先 typeof 核查再断言)收窄。
 * - source:后端 AlertPushSources 仅 auto/manual 两个具名常量(审查 X-16,与前端
 *   联合类型互指),越档即整条丢弃——后端若新增来源,计数器先行暴露而非静默改义;
 * - event:守卫未就绪(chunk 弱网装载失败的极小概率窗口)时降级——与 withGuard
 *   "宁可放过不可误杀"同口径(推送短命不可重放,chunk 失败不该吞掉正常推送),
 *   但 event 的对象性仍核,行内字段待守卫就绪后自然恢复全量校验。
 */
export function isAlertPushPayload(
  v: unknown,
  checkEventRow: ((v: unknown) => boolean) | null,
): v is AlertPushPayload {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  if (o.source !== 'auto' && o.source !== 'manual') return false
  if (checkEventRow === null) return typeof o.event === 'object' && o.event !== null
  return checkEventRow(o.event)
}

let connection: signalR.HubConnection | null = null
let starting: Promise<void> | null = null
// 代次令牌:start 在途期间发生 stop 时(StrictMode 双挂载/权限快速翻转的实际形态),
// 完成回调凭代次失配识别自己已被废弃——自杀防止"start 完成后又把已废弃连接赋回单例"
// 的孤儿双连接(每条告警 toast 两次、未读数 +2)
let epoch = 0
// 重连循环里出现 401 时置位:重连放弃路径的 onclose 收到的是最初断线错误(非 401),
// 靠该标记把"会话已吊销"带回跳登录判断
let reconnectSawUnauthorized = false

/**
 * 判定重连错误是否为会话失效(401):
 * signalr 10.x 的 negotiate 非 200 先 reject 普通 Error(消息含 "negotiate '401'"),
 * 随后 catch 把一切 negotiate 异常包装为 FailedToNegotiateWithServerError——该类直接
 * extends Error,不带 statusCode,故 retryReason 永远不是 HttpError,instanceof 判定
 * 是死代码。这里按"原生 HttpError 状态码 + 错误消息特征"双口径判定:
 * - HttpError 消息模板内嵌 "Status code '401'"(包装错误经字符串拼接后仍保留该特征);
 * - negotiate 层直接拒绝的消息为 "Unexpected status code returned from negotiate '401'"。
 */
export function isUnauthorizedRetryReason(reason: unknown): boolean {
  if (reason instanceof signalR.HttpError) return reason.statusCode === 401
  const message = reason instanceof Error ? reason.message : ''
  return message.includes("Status code '401'") || message.includes("negotiate '401'")
}

/**
 * 断线重试策略:指数退避封顶 60s,无限次重试;negotiate 401(会话已吊销/失效)返回 null
 * 终止重连,否则吊销账号会被无限重试且永不触发 onclose。
 */
class AlertRetryPolicy implements signalR.IRetryPolicy {
  nextRetryDelayInMilliseconds(context: signalR.RetryContext): number | null {
    if (isUnauthorizedRetryReason(context.retryReason)) {
      reconnectSawUnauthorized = true
      return null
    }
    return Math.min(60_000, 2 ** context.previousRetryCount * 1_000)
  }
}

const pushHandlers = new Set<(payload: AlertPushPayload) => void>()
const unreadHandlers = new Set<(count: number) => void>()
let baseGetter: () => number | null = () => null

/** 注入当前基地获取器(MainLayout 渲染时同步,避免 signalr→auth 模块环)。 */
export function setAlertBaseGetter(getter: () => number | null): void {
  baseGetter = getter
}

/** 会话失效统一去登录页:实现单点在 shared sessionRedirect(web http 基座同一出口)。 */
function redirectToLogin(): void {
  redirectToLoginShared({
    currentPath: window.location.pathname,
    search: window.location.search,
    exemptPrefixes: ['/login', '/setup'],
  })
}

function ensureHandlers(conn: signalR.HubConnection): void {
  // 回调入口 unknown + 谓词窄化:SignalR .on 回调实参类型是 (...args: any[]),泛型标注
  // 只是断言——这里显式封堵 any 缺口,核不过整条丢弃并计数,形状漂移不再静默流入 UI
  conn.on('ALERT', (payload: unknown) => {
    if (!isAlertPushPayload(payload, eventRowGuard)) {
      droppedPushCount.ALERT += 1
      return
    }
    const baseId = baseGetter()
    const event = payload.event
    // 按基地过滤:全域告警(0)不丢;其余仅在无基地过滤或匹配当前基地时投递
    if (event.baseId !== 0 && baseId !== null && event.baseId !== baseId) return
    pushHandlers.forEach((h) => h(payload))
  })
  conn.on('ALERT_READ', (count: unknown) => {
    // 服务端该载荷恒为 int(具体未读数,或 -1 = 重拉基线广播),故核整数不限符号;
    // 非整数(字符串/小数/NaN/null)即形状漂移,丢弃计数
    if (typeof count !== 'number' || !Number.isInteger(count)) {
      droppedPushCount.ALERT_READ += 1
      return
    }
    unreadHandlers.forEach((h) => h(count))
  })
  conn.onreconnected(() => {
    // -1 信号 = 断线窗口未知,调用方重拉 unread-count 基线
    unreadHandlers.forEach((h) => h(-1))
  })
  // 会话吊销守卫(服务端周期回查)通知:该连接对应的会话已被停用/改密/收权,
  // 数据面已在服务端摘除,这里跳登录让用户以有效会话重进
  conn.on('SESSION_REVOKED', redirectToLogin)
  conn.onclose((error) => {
    // 连接身份守卫:仅当关闭事件属于当前单例连接才复位与判定——StrictMode/启停抖动下
    // 旧连接迟到的 onclose 不得抹掉新连接引用(否则产生孤儿双连接、ALERT 双投)
    if (connection !== conn) return
    // 连接与"进行中的 start"一并复位,下次 startAlertHub() 才会真正重建连接
    connection = null
    starting = null
    // message 含 'Unauthorized' 为尽力而为的兜底(HTTP/2 下该特征不保证出现),主判据是重连标志
    const unauthorized = reconnectSawUnauthorized || !!error?.message.includes('Unauthorized')
    reconnectSawUnauthorized = false
    if (unauthorized) redirectToLogin()
  })
}

/** 惰性幂等建连;失败置空并抛错(调用方决定是否吞掉——布局层不因推送失败而阻塞)。 */
export function startAlertHub(): Promise<void> {
  // 已连接或正在重连都视为"已有连接":Reconnecting 窗口内重入不得另建第二条连接(同类双连竞态)
  if (
    connection?.state === signalR.HubConnectionState.Connected ||
    connection?.state === signalR.HubConnectionState.Reconnecting
  ) {
    return Promise.resolve()
  }
  starting ??= (async () => {
    const myEpoch = epoch
    // 守卫 chunk 预热:与建连并行装载(不阻塞 negotiate),失败不驻留下次建连重试;
    // 未就绪窗口内 ALERT 回调走降级档(见 isAlertPushPayload 注释)
    void guardsOf('devices').then((g) => {
      eventRowGuard = g.isAlertEventRow
    })
    const conn = new signalR.HubConnectionBuilder()
      .withUrl('/alert-hub', { withCredentials: true })
      .withAutomaticReconnect(new AlertRetryPolicy())
      .configureLogging(signalR.LogLevel.Error)
      .build()
    ensureHandlers(conn)
    try {
      await conn.start()
      if (myEpoch !== epoch) {
        // start 在途期间 stopAlertHub() 已介入:本次建连废弃,自行关闭防孤儿连接。
        // stop 方已把 starting 清空,这里不得再触碰模块态(新调用可能已占位)
        try {
          await conn.stop()
        } catch {
          /* 废弃连接停止失败无需处理:onclose 的连接身份守卫会兜住 */
        }
        return
      }
      connection = conn
      // 成功即复位:startAlertHub 返回的旧 Promise 不再代表连接存活,
      // 断线后(onclose)重入本函数时必须能重建连接
      starting = null
    } catch {
      // 废弃建连被 stop 中断不算失败:静默消化,且不得清 starting——
      // 它可能已被 stop 后的新 startAlertHub() 占位
      if (myEpoch !== epoch) return
      starting = null
      throw new Error('告警推送连接失败')
    }
  })()
  return starting
}

/** 登出/换号时显式关闭,不依赖整页跳转兜底;一并清 401 标志,防止残留到下个会话误跳登录。 */
export async function stopAlertHub(): Promise<void> {
  // 先升代次:在途 start 的完成回调据此识别废弃并自杀,不再把连接赋回单例
  epoch += 1
  const conn = connection
  connection = null
  starting = null
  reconnectSawUnauthorized = false
  if (conn) {
    try {
      await conn.stop()
    } catch {
      /* 停止失败无需处理 */
    }
  }
}

/** 订阅新告警推送,返回取消订阅函数。 */
export function onAlertPush(handler: (payload: AlertPushPayload) => void): () => void {
  pushHandlers.add(handler)
  return () => pushHandlers.delete(handler)
}

/** 订阅未读数变更(-1 = 需重拉基线),返回取消订阅函数。 */
export function onUnreadChanged(handler: (count: number) => void): () => void {
  unreadHandlers.add(handler)
  return () => unreadHandlers.delete(handler)
}
