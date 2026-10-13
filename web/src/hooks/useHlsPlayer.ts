import type Hls from 'hls.js'
import { useCallback, useEffect, useRef, useState } from 'react'

/** URL 预检(纯函数,渲染期推导错误文案;空串 = 通过)。 */
function validateUrl(url: string): string | null {
  const trimmed = url.trim()
  if (!trimmed) return '该摄像机未配置拉流地址,请在摄像机管理中补充'
  if (trimmed.startsWith('rtsp')) return 'NVR 直连流(rtsp)需海康控件环境,暂不支持网页播放'
  // §3.6 审查修复:HLS 判据改看 pathname 的扩展名(原 includes('.m3u8') 会把查询串/
  // 锚点里出现的 ".m3u8" 也放行);URL 只解析一次,扩展名判据与协议白名单复用同一实例
  // 审查修复 L-s1:协议白名单只放行 http/https(对齐 lib/tmap.ts 的协议校验口径),
  // 防 javascript:/data: 等异常 scheme 经摄像机配置进 video src;相对路径/裸串一并拒绝
  try {
    const parsed = new URL(trimmed)
    if (!parsed.pathname.toLowerCase().endsWith('.m3u8')) return '仅支持 HLS(m3u8)拉流地址'
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '拉流地址仅支持 http/https 协议,请检查摄像机配置'
    }
  } catch {
    return '拉流地址仅支持 http/https 协议,请检查摄像机配置'
  }
  return null
}

/**
 * HLS 拉流播放:
 * URL 预检渲染期推导(错误状态复位由调用方以 key 重挂消费组件承担)→
 * 动态 import hls.js(代次守卫防卸载抢跑)→ attach + play;
 * fatal error 给可行动提示;自动播放被拦截不改错误态——保留 video 与拉流,
 * 以 autoplayBlocked + resume 交给消费层渲染"点击播放"覆盖层
 * (此前把 video 换成 Alert 后画面不存在、提示成了死路,且拉流在后台空转)。
 * 返回错误文案、video ref 与自动播放恢复入口。
 */
export function useHlsPlayer(url: string | null) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [asyncError, setAsyncError] = useState<string | null>(null)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false)
  const preflightError = url ? validateUrl(url) : '该摄像机未配置拉流地址,请在摄像机管理中补充'
  const error = preflightError ?? asyncError

  useEffect(() => {
    const video = videoRef.current
    if (!url || !video || preflightError) return

    // 代次守卫:URL 切换/组件卸载后,旧代次的异步结果不再落 DOM
    let generation = 0
    let hls: Hls | null = null
    let disposed = false

    void import('hls.js')
      .then(({ default: HlsCtor }) => {
        if (disposed) return
        const gen = ++generation
        if (!HlsCtor.isSupported()) {
          setAsyncError('当前浏览器不支持 HLS 播放')
          return
        }
        hls = new HlsCtor({ manifestLoadingTimeOut: 10000 })
        hls.loadSource(url.trim())
        hls.attachMedia(video)
        hls.on(HlsCtor.Events.ERROR, (_event, data) => {
          if (!data.fatal || gen !== generation) return
          setAsyncError('监控流播放失败:拉流地址可能已过期,请在摄像机管理中更新')
          hls?.destroy()
          hls = null
        })
        void video.play().catch((e: unknown) => {
          // 自动播放策略拦截:不销毁 hls(销毁后点击将无画面可播),不换错误态
          // (错误态会把 video 换出成 Alert),只标记拦截态交覆盖层接手
          if (e instanceof DOMException && e.name === 'NotAllowedError') {
            setAutoplayBlocked(true)
          }
        })
      })
      .catch(() => setAsyncError('播放组件加载失败'))

    return () => {
      disposed = true
      generation++
      hls?.destroy()
    }
  }, [url, preflightError])

  // 覆盖层点击播放:用户手势内 play() 不会被自动播放策略拦截
  const resume = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    void video
      .play()
      .then(() => setAutoplayBlocked(false))
      .catch(() => {})
  }, [])

  return { videoRef, error, autoplayBlocked, resume }
}
