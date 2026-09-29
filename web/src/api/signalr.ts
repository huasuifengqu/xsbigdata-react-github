import * as signalR from '@microsoft/signalr'
import { redirectToLogin as redirectToLoginShared } from '@shared/effects/sessionRedirect'
import type { AlertEventRow } from './devices'

/**
 * 告警推送连接(模块级单例):
 * - /alert-hub,断线自动重连(指数退避封顶 60s,无限次——有限次放弃会让长断网后的
 *   推送静默失效直到整页刷新;仅 401 会话吊销交还 onclose 走跳登录),cookie 随同源请求携带;
 * - 服务端事件:ALERT(新告警,{event, source})/ ALERT_READ(未读数变更,-1 = 重连后重拉基线);
 * - 客户端按当前基地过滤(baseId=0 为全域告警不丢),基地获取器由布局层注入避免模块环;
 * - onclose 含 Unauthorized → 整页跳登录;登出时 stopAlertHub() 显式关闭。
 */

export interface AlertPushPayload {
  event: AlertEventRow
  source: 'auto' | 'manual'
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
  conn.on('ALERT', (payload: AlertPushPayload) => {
    const baseId = baseGetter()
    const event = payload.event
    // 按基地过滤:全域告警(0)不丢;其余仅在无基地过滤或匹配当前基地时投递
    if (event.baseId !== 0 && baseId !== null && event.baseId !== baseId) return
    pushHandlers.forEach((h) => h(payload))
  })
  conn.on('ALERT_READ', (count: number) => {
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
