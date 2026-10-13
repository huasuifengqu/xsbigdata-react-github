import { useEffect } from 'react'

/**
 * 大屏常驻展示防息屏:挂载即申请 Screen Wake Lock 保持屏幕常亮。
 * - 环境守卫:navigator.wakeLock 不存在(jsdom/旧浏览器)直接跳过,不申请不抛错;
 *   该 API 另要求安全上下文(生产 https;内网 http 下 request 会以
 *   NotAllowedError 拒绝),失败一律静默,不影响大屏正常功能。
 * - 页面隐藏时浏览器按规范自动释放锁,visibilitychange 回前台重新申请。
 * - 卸载清理:释放锁并摘除 visibilitychange 监听。
 */
export function useWakeLock(): void {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return
    let sentinel: WakeLockSentinel | null = null

    const requestLock = async (): Promise<void> => {
      // 已持有未释放则不重复申请(防 visibilitychange 与初次申请竞态叠加)
      if (sentinel && !sentinel.released) return
      try {
        sentinel = await navigator.wakeLock.request('screen')
      } catch {
        // 静默:非安全上下文(内网 http)/用户拒绝/文档隐藏期间申请均落此
      }
    }

    const onVisibilityChange = (): void => {
      // 隐藏时锁已由浏览器自动释放,无需干预;回前台重申请续住常亮
      if (document.visibilityState === 'visible') void requestLock()
    }

    void requestLock()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      // release 失败(锁已被系统收回)静默;置空防止卸载后再被误用
      void sentinel?.release().catch(() => {})
      sentinel = null
    }
  }, [])
}
