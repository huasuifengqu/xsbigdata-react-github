import * as signalR from '@microsoft/signalr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  isUnauthorizedRetryReason,
  onAlertPush,
  onUnreadChanged,
  setAlertBaseGetter,
  startAlertHub,
  stopAlertHub,
  type AlertPushPayload,
} from './signalr'

/**
 * 告警推送连接测试(替身口径,不断言传输细节):
 * - 401 判定纯函数(signalr 10.x 重连 retryReason 恒为包装 Error,钉住消息特征判定);
 * - 模块级单例的连接生命周期:单飞、代次废弃、401 跳登录、停止复位;
 * - 事件面:ALERT 按基地过滤、ALERT_READ/-1 基线信号、SESSION_REVOKED 跳登录。
 * @microsoft/signalr 以替身注入(FakeConn),零真实网络。
 */

const mocks = vi.hoisted(() => ({
  redirectToLogin: vi.fn(),
}))

vi.mock('@shared/effects/sessionRedirect', () => ({
  redirectToLogin: mocks.redirectToLogin,
}))

const hub = vi.hoisted(() => {
  /** HubConnection 替身:start 两跳(可注入失败),事件回调全部记录可回放。 */
  class FakeConn {
    state = 'Disconnected'
    handlers = new Map<string, (payload: unknown) => void>()
    closeHandler: ((error: Error | null) => void) | null = null
    reconnectedHandler: (() => void) | null = null
    start = vi.fn(async () => {
      await Promise.resolve()
      const err = hubFix.nextStartError
      hubFix.nextStartError = null
      if (err) {
        this.state = 'Disconnected'
        throw err
      }
      this.state = 'Connected'
    })
    stop = vi.fn(async () => {
      this.state = 'Disconnected'
    })
    on = vi.fn((name: string, cb: (payload: unknown) => void) => {
      this.handlers.set(name, cb)
    })
    onclose = vi.fn((cb: (error: Error | null) => void) => {
      this.closeHandler = cb
    })
    onreconnected = vi.fn((cb: () => void) => {
      this.reconnectedHandler = cb
    })
    push(name: string, payload: unknown): void {
      this.handlers.get(name)?.(payload)
    }
    emitClose(error: Error | null): void {
      this.closeHandler?.(error)
    }
    emitReconnected(): void {
      this.reconnectedHandler?.()
    }
  }

  const hubFix = {
    built: [] as FakeConn[],
    nextStartError: null as Error | null,
  }
  return { fix: hubFix, FakeConn }
})

vi.mock('@microsoft/signalr', () => {
  class HttpError extends Error {
    statusCode: number
    constructor(message: string, statusCode: number) {
      super(message)
      this.statusCode = statusCode
    }
  }
  class HubConnectionBuilder {
    withUrl = vi.fn(() => this)
    withAutomaticReconnect = vi.fn(() => this)
    configureLogging = vi.fn(() => this)
    build = vi.fn(() => {
      const conn = new hub.FakeConn()
      hub.fix.built.push(conn)
      return conn
    })
  }
  return {
    HttpError,
    HubConnectionBuilder,
    HubConnectionState: {
      Disconnected: 'Disconnected',
      Connecting: 'Connecting',
      Connected: 'Connected',
      Disconnecting: 'Disconnecting',
      Reconnecting: 'Reconnecting',
    },
    LogLevel: { Error: 'Error' },
  }
})

function lastConn() {
  return hub.fix.built[hub.fix.built.length - 1]!
}

beforeEach(async () => {
  vi.clearAllMocks()
  hub.fix.built.length = 0
  hub.fix.nextStartError = null
  await stopAlertHub()
})

describe('isUnauthorizedRetryReason', () => {
  it('原生 HttpError 按 statusCode 判定(401 命中,其余放过)', () => {
    expect(isUnauthorizedRetryReason(new signalR.HttpError('未授权', 401))).toBe(true)
    expect(isUnauthorizedRetryReason(new signalR.HttpError('服务错误', 500))).toBe(false)
  })

  it('negotiate 层包装错误(消息内嵌 Status code 401)命中', () => {
    // HttpConnection catch 包装后的形态:"Failed to complete negotiation with the server: " + e
    const wrapped = new Error(
      "Failed to complete negotiation with the server: HttpError: There was an error invoking the transport: Status code '401'",
    )
    expect(isUnauthorizedRetryReason(wrapped)).toBe(true)
  })

  it('negotiate 非 200 直接拒绝的普通 Error 命中', () => {
    expect(
      isUnauthorizedRetryReason(new Error("Unexpected status code returned from negotiate '401'")),
    ).toBe(true)
  })

  it('其他状态码与网络错误不误判', () => {
    expect(
      isUnauthorizedRetryReason(new Error("Unexpected status code returned from negotiate '500'")),
    ).toBe(false)
    expect(
      isUnauthorizedRetryReason(
        new Error('Error: NetworkError when attempting to fetch resource.'),
      ),
    ).toBe(false)
    expect(isUnauthorizedRetryReason(null)).toBe(false)
    expect(isUnauthorizedRetryReason(undefined)).toBe(false)
    expect(isUnauthorizedRetryReason('Status code 401')).toBe(false)
  })
})

describe('告警推送连接:生命周期', () => {
  it('建连单飞:已连接时重入不再建第二条连接(网络面只发一次)', async () => {
    await startAlertHub()
    expect(hub.fix.built).toHaveLength(1)
    expect(lastConn().state).toBe('Connected')

    await startAlertHub()
    expect(hub.fix.built).toHaveLength(1)
  })

  it('建连失败:抛出业务化错误且连接复位后可重试', async () => {
    hub.fix.nextStartError = new Error("negotiate '500'")
    await expect(startAlertHub()).rejects.toThrow('告警推送连接失败')

    await startAlertHub()
    expect(hub.fix.built).toHaveLength(2)
    expect(lastConn().state).toBe('Connected')
  })

  it('start 在途期间 stop:废弃建连自行关闭且不占单例(代次守卫)', async () => {
    const starting = startAlertHub()
    const conn = lastConn()
    await stopAlertHub()

    await starting
    expect(conn.stop).toHaveBeenCalled()
    // 废弃连接不写回单例:再次建连是真重建
    await startAlertHub()
    expect(hub.fix.built).toHaveLength(2)
  })

  it('onclose 带 Unauthorized:跳登录,复位后可重建', async () => {
    await startAlertHub()
    lastConn().emitClose(new Error('Error: Server returned status code 401: Unauthorized'))

    expect(mocks.redirectToLogin).toHaveBeenCalled()
    await startAlertHub()
    expect(hub.fix.built).toHaveLength(2)
  })

  it('普通断线 onclose:不跳登录', async () => {
    await startAlertHub()
    lastConn().emitClose(new Error('网络中断'))

    expect(mocks.redirectToLogin).not.toHaveBeenCalled()
  })
})

describe('告警推送连接:事件面', () => {
  it('ALERT 按当前基地过滤:全域不丢、跨基地丢弃、同基地投递', async () => {
    setAlertBaseGetter(() => 2)
    await startAlertHub()
    const seen: AlertPushPayload[] = []
    const off = onAlertPush((p) => seen.push(p))

    lastConn().push('ALERT', {
      event: { baseId: 3 },
      source: 'auto',
    } as unknown as AlertPushPayload)
    lastConn().push('ALERT', {
      event: { baseId: 2 },
      source: 'auto',
    } as unknown as AlertPushPayload)
    lastConn().push('ALERT', {
      event: { baseId: 0 },
      source: 'manual',
    } as unknown as AlertPushPayload)

    expect(seen.map((p) => p.event.baseId)).toEqual([2, 0])
    off()
  })

  it('无基地获取器时不过滤,一律投递', async () => {
    setAlertBaseGetter(() => null)
    await startAlertHub()
    const seen: AlertPushPayload[] = []
    const off = onAlertPush((p) => seen.push(p))

    lastConn().push('ALERT', {
      event: { baseId: 5 },
      source: 'auto',
    } as unknown as AlertPushPayload)
    expect(seen).toHaveLength(1)
    off()
  })

  it('ALERT_READ 分发未读数;重连完成投递 -1 重拉基线信号', async () => {
    await startAlertHub()
    const unread: number[] = []
    const off = onUnreadChanged((count) => unread.push(count))

    lastConn().push('ALERT_READ', 7)
    lastConn().emitReconnected()

    expect(unread).toEqual([7, -1])
    off()
  })

  it('SESSION_REVOKED(会话吊销通知):整页跳登录', async () => {
    await startAlertHub()
    lastConn().push('SESSION_REVOKED', null)

    expect(mocks.redirectToLogin).toHaveBeenCalled()
  })
})
