import { useEffect, useRef, useState } from 'react'
import type {} from 'altcha/types/react'
import type { WidgetMethods } from 'altcha/types'

/** auto 档位:挂载即解(onload,登录/注册常驻场景)与提交时解(onsubmit)。 */
export type AltchaAuto = 'onload' | 'onsubmit'

interface AltchaFieldProps {
  /** 挑战端点(后端裸 JSON,widget 自行 fetch 解析,不走前端 http 管线)。 */
  challengeUrl: string
  /**
   * payload 回调:widget 进入 verified 态回传 base64 payload;离开 verified 态
   * (含初次加载/过期/出错)回传 null。页面在提交前据此判定"人机验证是否完成"。
   */
  onPayload: (payload: string | null) => void
  auto?: AltchaAuto
}

/** statechange 事件的 detail 形状(widget 运行时派发,包类型未导出,按协议钉在此处)。 */
interface StateChangeDetail {
  state?: string
  payload?: string
}

/**
 * ALTCHA 人机验证控件(双端共用,2026-10-04 替代图形验证码):altcha-widget web component
 * 的 React 桥接。动态 import 注册组件定义(约 34KB gzip 不进首屏主包,portal 攻击面收窄),
 * 模块就绪前渲染等高占位防布局跳变。
 * 验证失败后换新挑战:由调用方 bump key 重挂(旧 payload 已被服务端 nonce 一次性消费,
 * widget reset 不保证重拉挑战,重挂语义最确定)。
 */
export function AltchaField({ challengeUrl, onPayload, auto = 'onload' }: AltchaFieldProps) {
  const hostRef = useRef<HTMLElement & Partial<WidgetMethods>>(null)
  const [isReady, setIsReady] = useState(false)

  // payload 回调经 ref 透传:事件监听只挂一次,不随调用方回调身份变化反复摘挂
  const onPayloadRef = useRef(onPayload)
  useEffect(() => {
    onPayloadRef.current = onPayload
  })

  // 副作用模块懒注册(web component define);动态 import 天然单例,多处挂载共享同一 chunk
  useEffect(() => {
    let disposed = false
    void import('altcha').then(() => {
      if (!disposed) setIsReady(true)
    })
    return () => {
      disposed = true
    }
  }, [])

  // isReady 前后 hostRef 才有真实元素:监听随就绪态挂/摘;AbortController 统一收口,
  // addEventListener 的 signal 与 cleanup 的 abort() 配对,免手写 removeEventListener
  useEffect(() => {
    const el = hostRef.current
    if (!el || !isReady) return
    const controller = new AbortController()
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<StateChangeDetail>).detail
      onPayloadRef.current(detail?.state === 'verified' ? (detail.payload ?? null) : null)
    }
    el.addEventListener('statechange', handler, { signal: controller.signal })
    return () => {
      controller.abort()
    }
  }, [isReady])

  // 模块未就绪时的等高占位(standard 布局高约 44px)
  if (!isReady) return <div style={{ minHeight: 44 }} aria-hidden="true" />

  return <altcha-widget ref={hostRef} challenge={challengeUrl} auto={auto} language="zh" />
}
