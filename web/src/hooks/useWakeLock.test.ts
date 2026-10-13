import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useWakeLock } from './useWakeLock'

/**
 * useWakeLock 守卫路径测试:jsdom 未实现 Screen Wake Lock,
 * 申请成功路径以 Object.defineProperty(navigator, 'wakeLock', …) 桩替
 * (同 TwoFactorDialog.test.tsx 桩 clipboard 的写法,用完 delete 清理)。
 */

/** 桩一条 WakeLockSentinel(仅含 hook 消费的 released/release 两个字段) */
function stubSentinel(): { released: boolean; release: ReturnType<typeof vi.fn> } {
  return { released: false, release: vi.fn().mockResolvedValue(undefined) }
}

describe('useWakeLock', () => {
  afterEach(() => {
    // 桩清理防串测试:navigator.wakeLock / document.visibilityState(如被覆写)
    delete (navigator as { wakeLock?: unknown }).wakeLock
    delete (document as { visibilityState?: unknown }).visibilityState
    vi.restoreAllMocks()
  })

  it('jsdom 无 wakeLock:守卫路径不抛错、无锁不申请', () => {
    // Arrange:未打桩即真实 jsdom 环境
    expect('wakeLock' in navigator).toBe(false)
    // Act + Assert:挂载/卸载全程静默,不产生任何异常
    expect(() => renderHook(() => useWakeLock()).unmount()).not.toThrow()
  })

  it('实现存在:挂载即申请 screen 锁,卸载时释放', async () => {
    // Arrange
    const sentinel = stubSentinel()
    const request = vi.fn().mockResolvedValue(sentinel)
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request },
      configurable: true,
    })
    // Act
    const { unmount } = renderHook(() => useWakeLock())
    await act(async () => {}) // flush:挂载申请为异步 promise
    unmount()
    await act(async () => {}) // flush:释放同样异步
    // Assert
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('screen')
    expect(sentinel.release).toHaveBeenCalledTimes(1)
  })

  it('申请被拒(内网 http 非安全上下文形态):静默不外抛', async () => {
    // Arrange:request 以 NotAllowedError 拒绝
    const request = vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError'))
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request },
      configurable: true,
    })
    // Act + Assert:拒绝被 catch 静默,挂载/卸载均不抛错
    expect(() => renderHook(() => useWakeLock()).unmount()).not.toThrow()
    await act(async () => {})
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('页面回前台(visible):visibilitychange 触发重申请续住常亮', async () => {
    // Arrange
    const sentinel = stubSentinel()
    const request = vi.fn().mockResolvedValue(sentinel)
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request },
      configurable: true,
    })
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true,
    })
    const { unmount } = renderHook(() => useWakeLock())
    await act(async () => {})
    expect(request).toHaveBeenCalledTimes(1)
    // Arrange 补充:模拟浏览器在页面隐藏期间自动释放锁(规范行为,
    // hook 守卫以此判定"锁已不在手"才允许重申请)
    sentinel.released = true
    // Act:回前台事件
    document.dispatchEvent(new Event('visibilitychange'))
    await act(async () => {})
    // Assert
    expect(request).toHaveBeenCalledTimes(2)
    unmount()
    await act(async () => {})
  })

  it('已持有未释放时不重复申请(防事件竞态叠加)', async () => {
    // Arrange
    const sentinel = stubSentinel()
    const request = vi.fn().mockResolvedValue(sentinel)
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request },
      configurable: true,
    })
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true,
    })
    const { unmount } = renderHook(() => useWakeLock())
    await act(async () => {})
    // Act:首锁仍在手,连发两次事件不再叠加申请
    document.dispatchEvent(new Event('visibilitychange'))
    document.dispatchEvent(new Event('visibilitychange'))
    await act(async () => {})
    // Assert
    expect(request).toHaveBeenCalledTimes(1)
    unmount()
    await act(async () => {})
  })
})
